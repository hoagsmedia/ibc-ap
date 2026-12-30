import { render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "./+page.svelte";

const event = (id: string, title: string, date: string) => ({
	id,
	title,
	img: null,
	description: null,
	content: null,
	location: "Clubhouse",
	members_only: false,
	event_date: new Date(date)
});
const show = (events: ReturnType<typeof event>[], loadFailed = false) =>
	render(Page, { data: { events, loadFailed } as never });

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-06-05T20:00:00Z"), toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

it("lists upcoming and past events with the time that was entered", () => {
	show([
		event("a", "Tasting tonight", "2026-06-05T18:00:00Z"),
		event("b", "Spring picnic", "2026-04-01T12:00:00Z")
	]);
	expect(screen.getByRole("heading", { name: "Upcoming Events" })).toBeInTheDocument();
	expect(screen.getByRole("heading", { name: "Past Events" })).toBeInTheDocument();
	expect(screen.getByText("Tasting tonight")).toBeInTheDocument();
	expect(screen.getByText("6:00 PM")).toBeInTheDocument();
});

it("explains when events can't be loaded", () => {
	show([], true);
	expect(screen.getByRole("alert")).toHaveTextContent("couldn't load events");
	expect(screen.queryByText("No Events Yet")).not.toBeInTheDocument();
});
