import { hash, verify } from "argon2";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { client, db } from "$lib/server/db";
import { invitationTokens, memberRolloutTokens, session, users } from "$lib/server/db/schema";
import { invalidateAllSessionsForUser } from "$lib/server/auth";
import { getEmailConflictMessage } from "$lib/server/mbr-uniqueness";
import { completeMemberRolloutActivation } from "$lib/server/member-rollout";
import { pendingMemberWhere } from "$lib/server/pending-members";

vi.mock("$lib/server/public-site", () => ({
	publicMemberKey: () => "",
	rebuildPublicPages: vi.fn()
}));

const { actions: loginActions } = await import("../../routes/login/+page.server");
const { actions: inviteActions } = await import("../../routes/invite/[token]/+page.server");
const { actions: editActions } = await import(
	"../../routes/(authed)/members/[id]/edit/+page.server"
);

// Runs only against a throwaway database you point at explicitly, with the app's tables in it:
// ACCOUNTS_TEST_DATABASE_URL=postgres://localhost/scratch DATABASE_URL=$ACCOUNTS_TEST_DATABASE_URL
const testDb = process.env.ACCOUNTS_TEST_DATABASE_URL;

const ADMIN = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const day = 86_400_000;
const later = new Date(Date.now() + day);

const event = (fields: Record<string, string>, extra: object = {}) => {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.set(key, value);
	return {
		request: new Request("http://test.local/", { method: "POST", body }),
		cookies: { set: vi.fn(), delete: vi.fn() },
		getClientAddress: () => "127.0.0.1",
		locals: { user: null },
		...extra
	} as never;
};
const outcome = (run: unknown) => Promise.resolve(run).catch((thrown: unknown) => thrown);
const member = async (id = MEMBER) => (await db.select().from(users).where(eq(users.id, id)))[0];

describe.skipIf(!testDb || testDb !== process.env.DATABASE_URL)("accounts, in a database", () => {
	beforeEach(async () => {
		await db.delete(users).where(inArray(users.id, [ADMIN, MEMBER, OTHER]));
		await db.delete(users).where(eq(users.email, "new@example.com"));
		await db.insert(users).values([
			{ id: ADMIN, name: "Test Admin", role: "admin", password_hash: "x", mbr: 9001 },
			{
				id: MEMBER,
				name: "Test Member",
				email: "Mixed.Case@Example.com ",
				username: "Member9002",
				role: "member",
				mbr: 9002,
				password_hash: await hash("password one"),
				account_active: true
			}
		]);
	});
	afterAll(() => client.end());

	it.each(["mixed.case@example.com", " MIXED.CASE@example.com ", "member9002"])(
		"signs in with %j however the account was typed",
		async (email) => {
			const result = await outcome(loginActions.login(event({ email, password: "password one" })));
			expect(result).toMatchObject({ status: 302, location: "/dashboard" });
		}
	);

	it("spots an email that differs only by capitals", async () => {
		expect(await getEmailConflictMessage(db, "mixed.case@example.com", OTHER)).toMatch(/already/);
		expect(await getEmailConflictMessage(db, "mixed.case@example.com", MEMBER)).toBeNull();
	});

	it("signs out other devices but keeps the current one", async () => {
		await db.insert(session).values([
			{ id: "test-this", userId: MEMBER, expires_at: later },
			{ id: "test-other", userId: MEMBER, expires_at: later }
		]);
		await invalidateAllSessionsForUser(MEMBER, "test-this");
		const left = await db.select().from(session).where(eq(session.userId, MEMBER));
		expect(left.map((s) => s.id)).toEqual(["test-this"]);
	});

	it("lets an invitation create only one account, even if used twice at once", async () => {
		await db.insert(invitationTokens).values({
			id: "test-invite",
			token: "test-invite-token",
			created_by_id: ADMIN,
			expires_at: later
		});
		const register = (email: string) =>
			outcome(
				inviteActions.register(
					event(
						{ name: "New Person", email, password: "password1", confirmPassword: "password1" },
						{ params: { token: "test-invite-token" } }
					)
				)
			);
		const results = await Promise.all([register("new@example.com"), register("new2@example.com")]);
		const statuses = results.map((r) => (r as { status: number }).status).sort();
		expect(statuses).toEqual([302, 400]);
		const made = await db
			.select()
			.from(users)
			.where(inArray(users.email, ["new@example.com", "new2@example.com"]));
		expect(made).toHaveLength(1);
		await db.delete(users).where(eq(users.id, made[0].id));
	});

	it("stops leftover activation links from resetting an active member's password", async () => {
		await db.update(users).set({ account_active: false }).where(eq(users.id, MEMBER));
		await db.insert(memberRolloutTokens).values(
			["test-a", "test-b"].map((id) => ({
				id,
				token: id,
				created_by_id: ADMIN,
				target_user_id: MEMBER,
				expires_at: later
			}))
		);
		const first = await hash("chosen by member");
		expect(await completeMemberRolloutActivation("test-a", first)).toEqual({ ok: true });
		expect(await completeMemberRolloutActivation("test-b", "x")).toMatchObject({ ok: false });
		expect(await verify((await member()).password_hash, "chosen by member")).toBe(true);
	});

	const edit = (row: Partial<typeof users.$inferSelect>, id = MEMBER) =>
		outcome(
			editActions.update(
				event(
					{
						__superform_id: "member-edit",
						id,
						name: "Test Member",
						email: "",
						role: row.role ?? "member",
						mbr: String(row.mbr ?? 0),
						msd: "",
						rung_in_date: "",
						sponsor: "",
						test_passed: row.test_passed?.toISOString() ?? ""
					},
					{ params: { id }, locals: { user: { id: ADMIN, role: "admin" } } }
				)
			)
		);

	it("keeps an admin's test date when their profile is saved", async () => {
		const passed = new Date("2020-05-06T00:00:00Z");
		await db.update(users).set({ test_passed: passed }).where(eq(users.id, ADMIN));
		expect(await edit({ role: "admin", mbr: 9001, test_passed: passed }, ADMIN)).toMatchObject({
			status: 303
		});
		expect((await member(ADMIN)).test_passed).toEqual(passed);
	});

	it("keeps a prospect on the waiting list after their profile is saved", async () => {
		const waiting = async () =>
			(await db.select().from(users).where(pendingMemberWhere())).map((u) => u.id);
		const passed = new Date("2026-01-02T00:00:00Z");
		await db
			.update(users)
			.set({ role: "guest", mbr: null, test_passed: passed })
			.where(eq(users.id, MEMBER));
		expect(await waiting()).toContain(MEMBER);

		expect(await edit({ role: "guest", test_passed: passed })).toMatchObject({ status: 303 });
		expect((await member()).mbr).toBeNull();
		expect(await waiting()).toContain(MEMBER);

		// Saved by the old version of the form.
		await db.update(users).set({ mbr: 0 }).where(eq(users.id, MEMBER));
		expect(await waiting()).toContain(MEMBER);
	});
});
