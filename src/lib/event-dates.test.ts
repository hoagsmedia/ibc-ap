import { expect, it } from "vitest";
import {
	clubNow,
	formatEventDate,
	formatEventTime,
	hasEventStarted,
	parseEventDateInput,
	toEventDateInput
} from "./event-dates";

// What the server saves when an admin types June 5, 6:00 PM.
const typedSixPm = new Date("2026-06-05T18:00:00Z");

it("shows the date and time the admin typed", () => {
	expect(formatEventDate(typedSixPm)).toBe("June 5, 2026");
	expect(formatEventTime(typedSixPm)).toBe("6:00 PM");
	expect(formatEventTime(new Date("2026-06-05T00:30:00Z"))).toBe("12:30 AM");
});

it("keeps an event upcoming until 6 PM club time, not 6 PM UTC", () => {
	expect(hasEventStarted(typedSixPm, new Date("2026-06-05T18:30:00Z"))).toBe(false);
	expect(hasEventStarted(typedSixPm, new Date("2026-06-06T00:59:00Z"))).toBe(false);
	expect(hasEventStarted(typedSixPm, new Date("2026-06-06T01:00:00Z"))).toBe(true);
});

it("follows daylight saving and midnight", () => {
	expect(clubNow(new Date("2026-01-01T08:05:00Z")).toISOString()).toBe("2026-01-01T00:05:00.000Z");
	expect(clubNow(new Date("2026-07-01T07:05:00Z")).toISOString()).toBe("2026-07-01T00:05:00.000Z");
});

it("reads and refills the form's date the same way in any server time zone", () => {
	expect(parseEventDateInput("2026-06-05T18:00")).toEqual(typedSixPm);
	expect(toEventDateInput(typedSixPm)).toBe("2026-06-05T18:00");
	expect(parseEventDateInput("nonsense")).toBeNull();
});
