import { db } from "$lib/server/db/index.js";
import { events } from "$lib/server/db/schema.js";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { PageServerLoad } from "./$types.js";

/** A static file: the database is read once per build, never when someone visits. */
export const prerender = true;

/**
 * Published events that aren't members-only, and only the fields the page shows. Admin changes
 * start a new build (`$lib/server/public-events`). If this query fails the build fails, which
 * leaves the previous page up.
 */
export const load: PageServerLoad = async () => {
	// CI and other builds without a database still have to succeed.
	if (!process.env.DATABASE_URL?.trim()) return { events: [] };

	return {
		events: await db
			.select({
				id: events.id,
				img: events.img,
				title: events.title,
				description: events.description,
				content: events.content,
				event_date: events.event_date,
				location: events.location,
				members_only: events.members_only
			})
			.from(events)
			.where(
				and(
					eq(events.is_published, 1),
					isNotNull(events.event_date),
					eq(events.members_only, false)
				)
			)
			.orderBy(desc(events.event_date))
	};
};
