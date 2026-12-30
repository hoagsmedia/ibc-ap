import { fail, redirect } from "@sveltejs/kit";
import { superValidate } from "sveltekit-superforms";
import { zod } from "sveltekit-superforms/adapters";
import { eventSchema } from "../event-schema";
import { db } from "$lib/server/db/index.js";
import { events } from "$lib/server/db/schema.js";
import type { PageServerLoad, Actions } from "./$types.js";
import { isAdmin, requireAdmin, requireUser } from "$lib/server/authz";
import { parseEventDateInput } from "$lib/event-dates";
import { isPublicEvent, rebuildPublicPages } from "$lib/server/public-site";

function generateId(): string {
	return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	return {
		form: await superValidate(zod(eventSchema))
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const user = requireUser(locals);
		if (!isAdmin(user)) {
			return fail(403, { message: "Forbidden" });
		}

		const form = await superValidate(request, zod(eventSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		let created: typeof events.$inferSelect | undefined;
		try {
			const eventId = generateId();
			const eventDate = parseEventDateInput(form.data.event_date);

			[created] = await db
				.insert(events)
				.values({
					id: eventId,
					title: form.data.title,
					description: form.data.description || null,
					content: form.data.content || null,
					event_date: eventDate,
					location: form.data.location || null,
					is_published: form.data.is_published ? 1 : 0,
					members_only: form.data.members_only,
					img: form.data.img || null,
					created_by_id: user.id
				})
				.returning();
		} catch (error) {
			console.error("Error creating event:", error);
			return fail(500, { form, message: "Failed to create event" });
		}

		const publicPage = isPublicEvent(created) ? await rebuildPublicPages() : null;
		throw redirect(302, publicPage ? `/admin/events?publicPage=${publicPage}` : "/admin/events");
	}
};
