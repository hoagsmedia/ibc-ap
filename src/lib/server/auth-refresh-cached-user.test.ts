import { afterEach, beforeEach, expect, it, vi } from "vitest";

// In-memory stand-ins: no network, no live env, no real accounts.
const cache = vi.hoisted(() => new Map<string, unknown>());
const fake = vi.hoisted(() => ({
	user: {} as Record<string, unknown>,
	sessionId: "",
	down: false
}));

vi.mock("@upstash/redis", () => ({
	Redis: class {
		get = async (key: string) => cache.get(key) ?? null;
		set = async (key: string, value: unknown) => {
			// Upstash hands back parsed JSON.
			cache.set(key, typeof value === "string" ? JSON.parse(value) : value);
		};
		del = async (key: string) => cache.delete(key);
	}
}));

vi.mock("$lib/server/db", () => {
	const rows = async () => {
		if (fake.down) throw new Error("database unavailable");
		const session = {
			id: fake.sessionId,
			userId: "user-synthetic",
			expires_at: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000)
		};
		return [{ id: session.id, session, user: { ...fake.user } }];
	};
	const chain = { select: () => chain, from: () => chain, innerJoin: () => chain, where: rows };
	return { db: chain };
});

beforeEach(() => {
	vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://cache.example.invalid");
	vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "synthetic-token");
	vi.stubEnv("KV_REST_API_URL", "");
	vi.stubEnv("KV_REST_API_TOKEN", "");
	vi.stubEnv("REDIS_URL", "");
	cache.clear();
	fake.down = false;
	fake.user = { id: "user-synthetic", name: "Synthetic", role: "guest", test_passed: null };
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

it("shows a changed user on their next request without signing them out", async () => {
	vi.resetModules();
	const { createHash } = await import("node:crypto");
	const { refreshCachedUser, validateSessionToken } = await import("$lib/server/auth");
	fake.sessionId = createHash("sha256").update("synthetic-token-value").digest("hex");

	await validateSessionToken("synthetic-token-value");
	expect(cache.size).toBe(1);
	fake.user.test_passed = new Date("2026-01-01T00:00:00Z");
	expect((await validateSessionToken("synthetic-token-value")).user?.test_passed).toBeNull();

	await refreshCachedUser("user-synthetic");
	const after = await validateSessionToken("synthetic-token-value");
	expect(after.session).not.toBeNull();
	expect(after.user?.test_passed).toEqual(new Date("2026-01-01T00:00:00Z"));
});

it("does not fail the change that was just saved when it cannot refresh", async () => {
	vi.resetModules();
	vi.spyOn(console, "error").mockImplementation(() => {});
	const { refreshCachedUser } = await import("$lib/server/auth");
	fake.down = true;
	await expect(refreshCachedUser("user-synthetic")).resolves.toBeUndefined();
});
