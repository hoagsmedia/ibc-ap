import { error, fail, redirect } from "@sveltejs/kit";
import { superValidate } from "sveltekit-superforms";
import { zod } from "sveltekit-superforms/adapters";
import { eventSchema } from "../../event-schema";
import { UTApi } from "uploadthing/server";
import { db } from "$lib/server/db/index.js";
import { events } from "$lib/server/db/schema.js";
import { parseEventDateInput, toEventDateInput } from "$lib/event-dates";
import { isPublicEvent, rebuildPublicPages } from "$lib/server/public-site";
import { fileKeyFromUploadThingUrl } from "$lib/server/uploadthing-files";
import { eq } from "drizzle-orm";
import type { PageServerLoad, Actions } from "./$types.js";

const utapi = new UTApi();

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.user || locals.user.role !== "admin") {
		throw redirect(302, "/");
	}

	const event = await db.select().from(events).where(eq(events.id, params.id)).limit(1);

	if (!event[0]) {
		throw error(404, "Event not found");
	}

	const eventData = event[0];

	const formattedEventDate = eventData.event_date ? toEventDateInput(eventData.event_date) : "";
	return {
		event: eventData,
		form: await superValidate(
			{
				title: eventData.title,
				description: eventData.description || "",
				content: eventData.content || "",
				event_date: formattedEventDate,
				location: eventData.location || "",
				is_published: Boolean(eventData.is_published),
				members_only: Boolean(eventData.members_only),
				img: eventData.img || ""
			},
			zod(eventSchema)
		)
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		if (!locals.user || locals.user.role !== "admin") {
			return fail(403, { message: "Forbidden" });
		}

		const form = await superValidate(request, zod(eventSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		let affectsPublicPage = false;
		try {
			const existing = await db.select().from(events).where(eq(events.id, params.id)).limit(1);
			const previousImageUrl = existing[0]?.img ?? null;
			const nextImageUrl = form.data.img || null;
			const eventDate = parseEventDateInput(form.data.event_date);

			const [updated] = await db
				.update(events)
				.set({
					title: form.data.title,
					description: form.data.description || null,
					content: form.data.content || null,
					event_date: eventDate,
					location: form.data.location || null,
					is_published: form.data.is_published ? 1 : 0,
					members_only: form.data.members_only,
					img: nextImageUrl,
					updated_at: new Date()
				})
				.where(eq(events.id, params.id))
				.returning();
			affectsPublicPage = isPublicEvent(existing[0]) || isPublicEvent(updated);

			if (previousImageUrl && previousImageUrl !== nextImageUrl) {
				const key = fileKeyFromUploadThingUrl(previousImageUrl);
				if (key) {
					// The event is already saved: a leftover file must not look like a failed save.
					await utapi
						.deleteFiles(key)
						.catch((err: unknown) => console.error("Old event image was not deleted:", err));
				}
			}
		} catch (error) {
			if (error instanceof Response) throw error;
			console.error("Error updating event:", error);
			return fail(500, { form, message: "Failed to update event" });
		}

		const publicPage = affectsPublicPage ? await rebuildPublicPages() : null;
		throw redirect(302, publicPage ? `/admin/events?publicPage=${publicPage}` : "/admin/events");
	}
};
