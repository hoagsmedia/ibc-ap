import { hash, verify } from "argon2";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic account and mocked DB: no database, no network.
const state = vi.hoisted(() => ({ password_hash: "" }));

vi.mock("$lib/server/db", () => ({
	db: {
		query: { users: { findFirst: async () => ({ id: "u1", password_hash: state.password_hash }) } },
		update: () => ({
			set: (row: { password_hash: string }) => ({
				where: async () => {
					state.password_hash = row.password_hash;
				}
			})
		})
	}
}));
vi.mock("$lib/server/auth", () => ({ refreshCachedUser: async () => {} }));

const { actions } = await import("./+page.server");

function updatePassword(currentPassword: string, newPassword: string) {
	const body = new FormData();
	body.set("currentPassword", currentPassword);
	body.set("newPassword", newPassword);
	body.set("confirmPassword", newPassword);
	return actions.updatePassword({
		locals: { user: { id: "u1" } },
		request: new Request("http://localhost/settings", { method: "POST", body })
	} as unknown as Parameters<typeof actions.updatePassword>[0]);
}

describe("/settings updatePassword", () => {
	beforeEach(async () => {
		state.password_hash = await hash("old password");
	});

	it("saves the new password exactly as typed, including outer spaces", async () => {
		await updatePassword("old password", " new password ");
		expect(await verify(state.password_hash, " new password ")).toBe(true);
	});

	it("accepts a current password that starts or ends with a space", async () => {
		state.password_hash = await hash(" old password ");
		await updatePassword(" old password ", "new password");
		expect(await verify(state.password_hash, "new password")).toBe(true);
	});
});
