import { dev } from "$app/environment";
import { env } from "$env/dynamic/private";
import type { Event } from "$lib/server/db/schema.js";

type Listing = Pick<Event, "is_published" | "members_only" | "event_date">;

/** What to tell an admin about the public page: it's being rebuilt, or the rebuild didn't start. */
export type PublicPageStatus = "updating" | "failed";

/** Same rule as the query in `routes/events/+page.server.ts`. */
export const isPublicEvent = (event: Listing | undefined) =>
	!!event && event.is_published === 1 && !event.members_only && !!event.event_date;

/**
 * `/events` is a static file made at build time, so it only changes when the site is rebuilt.
 * Asks Vercel for that build. Never throws: the admin's change is already saved.
 */
export async function rebuildPublicEvents(): Promise<PublicPageStatus> {
	if (dev) return "updating";
	const hook = env.EVENTS_DEPLOY_HOOK_URL?.trim();
	if (!hook) {
		console.error("EVENTS_DEPLOY_HOOK_URL is not set; /events was not rebuilt.");
		return "failed";
	}
	try {
		const res = await fetch(hook, { method: "POST", signal: AbortSignal.timeout(5000) });
		if (res.ok) return "updating";
		console.error("The /events rebuild was refused with status", res.status);
	} catch (err) {
		// Only the error's name: its message could include the secret hook URL.
		console.error("The /events rebuild request failed:", err instanceof Error ? err.name : "");
	}
	return "failed";
}
