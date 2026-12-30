import { fail, type RequestEvent } from "@sveltejs/kit";
import { dev } from "$app/environment";
import { env } from "$env/dynamic/private";
import { isAdmin, requireUser } from "$lib/server/authz";
import type { Event, User } from "$lib/server/db/schema.js";

type Listing = Pick<Event, "is_published" | "members_only" | "event_date">;

/** What to tell an admin about the public page: it's being rebuilt, or the rebuild didn't start. */
export type PublicPageStatus = "updating" | "failed";

/** Same rule as the query in `routes/events/+page.server.ts`. */
export const isPublicEvent = (event: Listing | undefined) =>
	!!event && event.is_published === 1 && !event.members_only && !!event.event_date;

/** The parts of a user the member counts on `/members` depend on, as one comparable value. */
export function publicMemberKey(user: Pick<User, "role" | "mbr" | "test_passed"> | undefined) {
	if (!user || user.role === "guest") return "not counted";
	return `counted,number:${(user.mbr ?? 0) > 0},test:${user.test_passed != null}`;
}

/**
 * `/events`, `/stats` and `/members` are static files made at build time, so they only change when
 * the site is rebuilt. Asks Vercel for that build. Never throws: the change is already saved.
 */
export async function rebuildPublicPages(): Promise<PublicPageStatus> {
	if (dev) return "updating";
	const hook = env.EVENTS_DEPLOY_HOOK_URL?.trim();
	if (!hook) {
		console.error("EVENTS_DEPLOY_HOOK_URL is not set; public pages were not rebuilt.");
		return "failed";
	}
	try {
		const res = await fetch(hook, { method: "POST", signal: AbortSignal.timeout(5000) });
		if (res.ok) return "updating";
		console.error("The public page rebuild was refused with status", res.status);
	} catch (err) {
		// Only the error's name: its message could include the secret hook URL.
		console.error("The public page rebuild request failed:", err instanceof Error ? err.name : "");
	}
	return "failed";
}

/** Retry button in `PublicPageNotice.svelte`, for when a rebuild didn't start. */
export async function rebuildPublicPagesAction({ locals }: Pick<RequestEvent, "locals">) {
	if (!isAdmin(requireUser(locals))) return fail(403, { message: "Forbidden" });
	return { success: true, publicPage: await rebuildPublicPages() };
}
