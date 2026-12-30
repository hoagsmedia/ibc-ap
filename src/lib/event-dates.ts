/**
 * Admins type an event's local clock time and the server, which runs in UTC, saves it as if it
 * were UTC. Reading it back in UTC shows the time they typed, whatever the visitor's time zone.
 */
const CLUB_TIME_ZONE = "America/Los_Angeles";

const dateFormat = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "long",
	day: "numeric",
	timeZone: "UTC"
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
	hour: "numeric",
	minute: "2-digit",
	timeZone: "UTC"
});
const clubClock = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
	hourCycle: "h23",
	timeZone: CLUB_TIME_ZONE
});

export const formatEventDate = (date: Date) => dateFormat.format(date);
export const formatEventTime = (date: Date) => timeFormat.format(date);

/** The club's current clock time, saved the same way event times are. */
export function clubNow(now = new Date()): Date {
	const part = Object.fromEntries(
		clubClock.formatToParts(now).map(({ type, value }) => [type, Number(value)])
	);
	return new Date(Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute));
}

export const hasEventStarted = (date: Date, now = new Date()) => date <= clubNow(now);

/** The event's calendar day as a local date, for formatters that use the visitor's time zone. */
export const eventCalendarDay = (date: Date) =>
	new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

/** Reads the form's `YYYY-MM-DDTHH:mm` as club clock time, whatever time zone the server is in. */
export function parseEventDateInput(value: string): Date | null {
	const date = new Date(`${value.slice(0, 16)}Z`);
	return Number.isNaN(date.getTime()) ? null : date;
}

export function toEventDateInput(date: Date): string {
	return date.toISOString().slice(0, 16);
}
