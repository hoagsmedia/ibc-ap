import { db } from "$lib/server/db/index.js";
import { users } from "$lib/server/db/schema.js";
import { inArray, sql } from "drizzle-orm";
import type { PageServerLoad } from "./$types";

/** A static file: the database is read once per build, never when someone visits. */
export const prerender = true;

/**
 * Three counts and nothing about any one member. Changes that affect them start a new build
 * (`publicMemberKey` in `$lib/server/public-site`).
 */
export const load: PageServerLoad = async () => {
	// CI and other builds without a database still have to succeed.
	if (!process.env.DATABASE_URL?.trim()) {
		return { publicStats: { totalMembers: 0, withMemberNumber: 0, withBeerTest: 0 } };
	}

	const [publicStats] = await db
		.select({
			totalMembers: sql<number>`count(*)::int`,
			withMemberNumber: sql<number>`(count(*) filter (where ${users.mbr} > 0))::int`,
			withBeerTest: sql<number>`(count(*) filter (where ${users.test_passed} is not null))::int`
		})
		.from(users)
		.where(inArray(users.role, ["member", "admin"]));
	return { publicStats };
};
