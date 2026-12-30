import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock("$env/dynamic/private", () => ({ env }));
vi.mock("$app/environment", () => ({ dev: false }));

import { isPublicEvent, rebuildPublicEvents } from "./public-events";

const HOOK = "https://hooks.test/secret-token";
const fetchMock = vi.fn();
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	env.EVENTS_DEPLOY_HOOK_URL = HOOK;
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	logged.mockRestore();
});

it("counts only published, dated events that aren't members-only as public", () => {
	const event = { is_published: 1, members_only: false, event_date: new Date() };
	expect(isPublicEvent(event)).toBe(true);
	expect(isPublicEvent({ ...event, is_published: 0 })).toBe(false);
	expect(isPublicEvent({ ...event, members_only: true })).toBe(false);
	expect(isPublicEvent({ ...event, event_date: null })).toBe(false);
	expect(isPublicEvent(undefined)).toBe(false);
});

it("asks Vercel for one build", async () => {
	fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
	expect(await rebuildPublicEvents()).toBe("updating");
	expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
		HOOK,
		expect.objectContaining({ method: "POST" })
	);
});

it("reports a failure without throwing or logging the secret URL", async () => {
	fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
	expect(await rebuildPublicEvents()).toBe("failed");
	fetchMock.mockRejectedValueOnce(new Error(`could not reach ${HOOK}`));
	expect(await rebuildPublicEvents()).toBe("failed");
	env.EVENTS_DEPLOY_HOOK_URL = "";
	expect(await rebuildPublicEvents()).toBe("failed");
	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-token");
});
