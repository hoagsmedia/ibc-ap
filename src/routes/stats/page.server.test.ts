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

it("never sends a surname, even to the page's source", async () => {
	query.mockImplementation(async (sql: string) => {
		if (sql.includes("stats_keg_credits")) {
			return {
				rows: [
					[2, "Sample Surname", 7, 4.5, false],
					[1, "Jeff Wilkens", 1, 0, false],
					[3, "Other Surname Jr", null, 1, true]
				]
			};
		}
		if (sql.includes("sum(")) return { rows: [["110"]] };
		return { rows: [[572, "Sample Ale", "2026-01-02", null, null, 15.5]] };
	});

	const data = await run();
	expect(JSON.stringify(data)).not.toMatch(/Surname|Wilkens/);
	expect(data).toMatchObject({
		totals: { totalGallons: 110, totalBarrels55Gal: 2 },
		kegCreditsDisplay: {
			mode: "all",
			rows: [
				{ member_label: "Jeff", credits: "Capital Man" },
				{ member_label: "Sample", credits: "4.5", member_number: 7 },
				{ member_label: "Other", credits: "1", is_cik: true }
			]
		},
		beerPreview: [{ keg_number: 572, beer_name: "Sample Ale", gallons: 15.5 }]
	});
});

it("builds without a database, but fails the build if the database is down", async () => {
	query.mockRejectedValue(new Error("database down"));
	await expect(run()).rejects.toThrow();

	query.mockClear();
	vi.stubEnv("DATABASE_URL", "");
	expect(await run()).toMatchObject({ beerPreview: [], totals: { totalGallons: 0 } });
	expect(query).not.toHaveBeenCalled();
});
