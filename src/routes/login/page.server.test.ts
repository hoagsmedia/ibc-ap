import { hash } from "argon2";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic accounts, mocked DB and sessions: no database, no network.
const state = vi.hoisted(() => ({
	user: null as null | Record<string, unknown>,
	inserted: null as null | Record<string, unknown>,
	counts: new Map<string, number>()
}));

vi.mock("$lib/server/redis", () => ({
	incrementWithExpiry: async (key: string) => {
		const count = (state.counts.get(key) ?? 0) + 1;
		state.counts.set(key, count);
		return count;
	}
}));

vi.mock("$lib/server/db", () => {
	const db = {
		select: () => ({ from: () => ({ where: async () => (state.user ? [state.user] : []) }) }),
		insert: () => ({
			values: async (row: Record<string, unknown>) => {
				state.inserted = row;
			}
		}),
		transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db)
	};
	return { db };
});
vi.mock("$lib/server/auth", () => ({
	generateSessionToken: () => "synthetic-token",
	createSession: async () => ({ expires_at: new Date() }),
	setSessionTokenCookie: () => {}
}));
vi.mock("$lib/server/invitations", () => ({
	validateInvitationToken: async () => ({
		valid: true,
		invitation: { inviter_name: "Synthetic Sponsor" }
	}),
	markInvitationTokenAsUsed: async () => true
}));
vi.mock("$lib/server/username", () => ({ getUniqueUsernameForNewUser: async () => "synthetic" }));

const { actions } = await import("./+page.server");
const { actions: inviteActions } = await import("../invite/[token]/+page.server");

function body(fields: Record<string, string>) {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return new Request("http://localhost/", { method: "POST", body: data });
}

function login(password: string, ip = "192.0.2.1") {
	return actions.login({
		getClientAddress: () => ip,
		request: body({ email: "prospect@example.com", password })
	} as unknown as Parameters<typeof actions.login>[0]);
}

function register(password: string) {
	return inviteActions.register({
		locals: { user: null },
		params: { token: "synthetic" },
		request: body({
			name: "Synthetic Prospect",
			email: "prospect@example.com",
			password,
			confirmPassword: password
		})
	} as unknown as Parameters<typeof inviteActions.register>[0]);
}

beforeEach(() => {
	state.user = null;
	state.inserted = null;
	state.counts.clear();
});

describe("/login attempt limits", () => {
	it("doesn't lock a member out because someone else kept guessing", async () => {
		for (let i = 0; i < 100; i++) await login("wrong-guess", "192.0.2.66");
		expect(await login("wrong-guess", "192.0.2.66")).toMatchObject({ status: 429 });
		expect(await login("wrong-guess", "192.0.2.1")).toMatchObject({ status: 400 });
	});

	it("still stops guessing spread over many addresses", async () => {
		for (let i = 0; i < 40; i++) await login("wrong-guess", `198.51.100.${i}`);
		expect(await login("wrong-guess", "192.0.2.1")).toMatchObject({ status: 429 });
	});
});

describe("/login actions", () => {
	it("exposes only login; open self-registration is not available", () => {
		expect(Object.keys(actions)).toEqual(["login"]);
	});

	it.each([24, 25, 255])("signs in with a %i-character password set at signup", async (length) => {
		const password = "x".repeat(length);
		await expect(register(password)).rejects.toMatchObject({ status: 302 });
		state.user = { ...state.inserted, website_first_login_at: new Date() };
		await expect(login(password)).rejects.toMatchObject({ status: 302, location: "/dashboard" });
	});

	it("rejects a password over the limit at signup and at login", async () => {
		const password = "x".repeat(256);
		expect(await register(password)).toMatchObject({ status: 400 });
		expect(state.inserted).toBeNull();

		state.user = {
			id: "u1",
			password_hash: await hash(password),
			role: "guest",
			account_active: true
		};
		expect(await login(password)).toMatchObject({ status: 400 });
	});
});
