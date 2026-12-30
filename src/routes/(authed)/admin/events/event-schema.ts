import { z } from "zod";

/** Shared by the create and edit forms, in the browser and on the server. */
export const eventSchema = z.object({
	title: z.string().trim().min(1, "Title is required").max(255, "Title is too long"),
	description: z.string().optional(),
	content: z.string().optional(),
	event_date: z.string().min(1, "Event date is required"),
	location: z.string().optional(),
	is_published: z.boolean().default(false),
	/** When true, /events lists this only for logged-in members and admins. */
	members_only: z.boolean().default(false),
	img: z.string().optional()
});
