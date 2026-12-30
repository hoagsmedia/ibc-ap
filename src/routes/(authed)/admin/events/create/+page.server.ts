import { fail, redirect } from '@sveltejs/kit';
import { superValidate } from 'sveltekit-superforms';
import { zod } from 'sveltekit-superforms/adapters';
import { z } from 'zod';
import { db } from '$lib/server/db/index.js';
import { events } from '$lib/server/db/schema.js';
import type { PageServerLoad, Actions } from './$types.js';
import { isAdmin, requireAdmin, requireUser } from '$lib/server/authz';
import { isPublicEvent, rebuildPublicEvents } from '$lib/server/public-events';

function generateId(): string {
	return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

const createEventSchema = z.object({
	title: z.string().min(1, 'Title is required').max(255, 'Title is too long'),
	description: z.string().min(1, 'Description is required').max(100, 'Description is too long'),
	content: z.string().min(1, 'Content is required').max(1000, 'Content is too long'),
	event_date: z.string().min(1, 'Event date is required'),
	location: z.string(),
	is_published: z.boolean().default(false),
	/** When true, /events lists this only for logged-in members and admins. */
	members_only: z.boolean().default(false),
	img: z.string().optional()
});

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	return {
		form: await superValidate(zod(createEventSchema))
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const user = requireUser(locals);
		if (!isAdmin(user)) {
			return fail(403, { message: 'Forbidden' });
		}

		const form = await superValidate(request, zod(createEventSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		let created: typeof events.$inferSelect | undefined;
		try {
			const eventId = generateId();
			const eventDate = form.data.event_date ? new Date(form.data.event_date) : null;

			[created] = await db.insert(events).values({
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
			}).returning();
		} catch (error) {
			console.error('Error creating event:', error);
			return fail(500, { form, message: 'Failed to create event' });
		}

		const publicPage = isPublicEvent(created) ? await rebuildPublicEvents() : null;
		throw redirect(302, publicPage ? `/admin/events?publicPage=${publicPage}` : '/admin/events');
	}
};
