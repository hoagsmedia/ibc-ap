import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("$lib/server/db/index.js", () => ({ db: drizzle(query) }));

import { load } from "./+page.server";

const run = () => load({} as never);
beforeEach(() => {
	query.mockReset();
});

it("asks only for published, dated events that aren't members-only", async () => {
	query.mockResolvedValue({ rows: [] });
	expect(await run()).toEqual({ events: [], loadFailed: false });

	const [sql, params] = query.mock.calls[0];
	expect(sql).toContain('"is_published" = $1');
	expect(sql).toContain('"event_date" is not null');
	expect(sql).toContain('"members_only" = $2');
	expect(params).toEqual([1, false]);
	expect(sql).not.toContain("created_by_id");
});

it("says events could not be loaded instead of claiming there are none", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	query.mockRejectedValue(new Error("database down"));
	expect(await run()).toEqual({ events: [], loadFailed: true });
});
