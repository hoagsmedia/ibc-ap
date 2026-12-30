import { db } from "$lib/server/db/index.js";
import { events } from "$lib/server/db/schema.js";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { PageServerLoad } from "./$types.js";

/** Public page: published events that aren't members-only, and only the fields the page shows. */
export const load: PageServerLoad = async () => {
	try {
		const publicEvents = await db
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
			.orderBy(desc(events.event_date));
		return { events: publicEvents, loadFailed: false };
	} catch (err) {
		console.error("Could not load public events:", err);
		return { events: [], loadFailed: true };
	}
};
