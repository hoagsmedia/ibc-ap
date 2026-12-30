import { drizzle } from "drizzle-orm/pg-proxy";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("$lib/server/db/index.js", () => ({ db: drizzle(query) }));

import { load, prerender } from "./+page.server";

const run = () => load({} as never);
beforeEach(() => {
	query.mockReset();
	vi.stubEnv("DATABASE_URL", "postgres://unused");
});
afterEach(() => vi.unstubAllEnvs());

it("is a static page", () => expect(prerender).toBe(true));

it("asks only for published, dated events that aren't members-only", async () => {
	query.mockResolvedValue({ rows: [] });
	expect(await run()).toEqual({ events: [] });

	const [sql, params] = query.mock.calls[0];
	expect(sql).toContain('"is_published" = $1');
	expect(sql).toContain('"event_date" is not null');
	expect(sql).toContain('"members_only" = $2');
	expect(params).toEqual([1, false]);
	expect(sql).not.toContain("created_by_id");
});

it("lets the build fail rather than replace the page with an empty one", async () => {
	query.mockRejectedValue(new Error("database down"));
	await expect(run()).rejects.toThrow();
});

it("builds without a database", async () => {
	vi.stubEnv("DATABASE_URL", "");
	expect(await run()).toEqual({ events: [] });
	expect(query).not.toHaveBeenCalled();
});
