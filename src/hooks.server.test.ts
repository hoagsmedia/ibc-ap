import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
	validateSessionToken: vi.fn(),
	setSessionTokenCookie: vi.fn(),
	deleteSessionTokenCookie: vi.fn(),
	invalidateSession: vi.fn()
}));
vi.mock("$lib/server/auth.js", () => auth);

import { handle } from "./hooks.server";

const resolve = vi.fn(async () => new Response("page"));
function request(routeId: string) {
	const event = {
		cookies: { get: () => "token" },
		url: new URL("http://test.local/"),
		route: { id: routeId },
		locals: {}
	};
	return { event, response: async () => handle({ event, resolve } as never) };
}

beforeEach(() => vi.clearAllMocks());

it("keeps people signed in when the database can't be reached", async () => {
	auth.validateSessionToken.mockResolvedValue({ session: null, user: null, error: "down" });

	await expect(request("/(authed)/dashboard").response()).rejects.toMatchObject({ status: 503 });
	const publicPage = request("/history");
	expect((await publicPage.response()).status).toBe(200);
	expect(publicPage.event.locals).toMatchObject({ user: null });
	expect(auth.deleteSessionTokenCookie).not.toHaveBeenCalled();
});

it("clears the cookie when the session really is gone", async () => {
	auth.validateSessionToken.mockResolvedValue({ session: null, user: null });
	await request("/(authed)/dashboard").response();
	expect(auth.deleteSessionTokenCookie).toHaveBeenCalledOnce();
});
