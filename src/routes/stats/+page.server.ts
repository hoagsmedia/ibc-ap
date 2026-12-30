import { db } from "$lib/server/db/index.js";
import { statsBeerConsumed, statsKegCredits } from "$lib/server/db/schema.js";
import { formatKegCreditsForDisplay } from "$lib/stats-keg-credits-display.js";
import { statsPublicMemberLabel } from "$lib/stats-public-privacy.js";
import { beerTotalsFromGallonSum, buildKegCreditsDisplay } from "$lib/stats-snapshot.js";
import { desc, sum } from "drizzle-orm";
import type { PageServerLoad } from "./$types.js";

/** A static file: the database is read once per build, never when someone visits. */
export const prerender = true;

/**
 * Everything returned here can be read in the page's source, so surnames are removed now rather
 * than when the page is drawn. If a query fails the build fails, which leaves the previous page up.
 */
export const load: PageServerLoad = async () => {
	// CI and other builds without a database still have to succeed.
	const hasDatabase = Boolean(process.env.DATABASE_URL?.trim());

	const credits = hasDatabase
		? await db
				.select({
					sort_order: statsKegCredits.sort_order,
					member_label: statsKegCredits.member_label,
					member_number: statsKegCredits.member_number,
					credits: statsKegCredits.credits,
					is_cik: statsKegCredits.is_cik
				})
				.from(statsKegCredits)
		: [];
	const latestKegs = hasDatabase
		? await db
				.select({
					keg_number: statsBeerConsumed.keg_number,
					beer_name: statsBeerConsumed.beer_name,
					purchased_on: statsBeerConsumed.purchased_on,
					delivered_on: statsBeerConsumed.delivered_on,
					finished_on: statsBeerConsumed.finished_on,
					gallons: statsBeerConsumed.gallons
				})
				.from(statsBeerConsumed)
				.orderBy(desc(statsBeerConsumed.keg_number))
				.limit(3)
		: [];
	const [gallons] = hasDatabase
		? await db.select({ total: sum(statsBeerConsumed.gallons) }).from(statsBeerConsumed)
		: [];

	return {
		totals: beerTotalsFromGallonSum(gallons?.total),
		kegCreditsDisplay: buildKegCreditsDisplay(
			credits.map((row) => ({
				sort_order: row.sort_order,
				member_label: statsPublicMemberLabel(row.member_label),
				member_number: row.member_number,
				credits: formatKegCreditsForDisplay(row),
				is_cik: row.is_cik
			}))
		),
		beerPreview: latestKegs,
		updatedAt: new Date()
	};
};
