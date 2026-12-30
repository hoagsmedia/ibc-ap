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

it("is a static page holding only the three counts", async () => {
	query.mockResolvedValue({ rows: [[30, 20, 10]] });
	expect(prerender).toBe(true);
	expect(await run()).toEqual({
		publicStats: { totalMembers: 30, withMemberNumber: 20, withBeerTest: 10 }
	});
	expect(query.mock.calls[0][1]).toEqual(["member", "admin"]);
});

it("builds without a database", async () => {
	vi.stubEnv("DATABASE_URL", "");
	await run();
	expect(query).not.toHaveBeenCalled();
});
