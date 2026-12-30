import { TransactionRollbackError } from "drizzle-orm";
import type { PageServerLoad, Actions } from "./$types";
import { validateInvitationToken, markInvitationTokenAsUsed } from "$lib/server/invitations";
import { getUniqueUsernameForNewUser } from "$lib/server/username";
import { error, redirect, fail } from "@sveltejs/kit";
import { hash } from "argon2";
import { PASSWORD_MAX_LENGTH } from "$lib/password-limits";
import { db } from "$lib/server/db";
import * as table from "$lib/server/db/schema";
import { emailMatches } from "$lib/server/email-match";

export const load: PageServerLoad = async ({ params, locals }) => {
	if (locals.user) {
		throw redirect(302, "/dashboard");
	}

	const { token } = params;

	if (!token) {
		throw error(404, "Invalid invitation link");
	}

	const { valid, invitation } = await validateInvitationToken(token);

	if (!valid || !invitation) {
		throw error(404, "Invalid or expired invitation link");
	}

	return {
		token,
		invitation,
		sponsorName: invitation.inviter_name?.trim() || "Unknown"
	};
};

export const actions: Actions = {
	register: async (event) => {
		if (event.locals.user) {
			throw redirect(302, "/dashboard");
		}

		const { params, request } = event;
		const { token } = params;

		if (!token) {
			return fail(400, { message: "Invalid invitation token" });
		}

		const { valid, invitation } = await validateInvitationToken(token);
		if (!valid || !invitation) {
			return fail(400, { message: "Invalid or expired invitation link" });
		}

		const formData = await request.formData();
		const name = String(formData.get("name") ?? "").trim();
		const email = String(formData.get("email") ?? "")
			.trim()
			.toLowerCase();
		const password = String(formData.get("password") ?? "");
		const confirmPassword = String(formData.get("confirmPassword") ?? "");
		const phone = String(formData.get("phone") ?? "").trim();
		const address = String(formData.get("address") ?? "").trim();
		const bio = String(formData.get("bio") ?? "").trim();
		const hobbies = String(formData.get("hobbies") ?? "").trim();
		const likes = String(formData.get("likes") ?? "").trim();
		const sponsorName = invitation.inviter_name?.trim() || null;

		if (!name || name.length < 2) {
			return fail(400, { message: "Name must be at least 2 characters long" });
		}

		// Same rule as the login form, so nobody can sign up with an email they can't sign in with.
		if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return fail(400, { message: "Valid email address is required" });
		}

		if (!password || password.length < 8) {
			return fail(400, { message: "Password must be at least 8 characters long" });
		}

		if (password.length > PASSWORD_MAX_LENGTH) {
			return fail(400, {
				message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long`
			});
		}

		if (password !== confirmPassword) {
			return fail(400, { message: "Passwords do not match" });
		}

		try {
			const [existingUser] = await db.select().from(table.users).where(emailMatches(email));

			if (existingUser) {
				return fail(400, { message: "Email address is already registered" });
			}

			const passwordHash = await hash(password);
			const username = await getUniqueUsernameForNewUser(name);

			const userId = crypto.randomUUID();
			const newUser = {
				id: userId,
				name,
				username,
				email,
				password_hash: passwordHash,
				phone: phone || null,
				address: address || null,
				bio: bio || null,
				hobbies: hobbies || null,
				img: null,
				role: "guest" as const,
				likes: likes || null,
				mbr: null,
				msd: null,
				sponsor: sponsorName,
				dops: false,
				dops_date: null,
				meeting_1_date: null,
				meeting_2_date: null,
				meeting_3_date: null,
				test_passed: null,
				account_active: true,
				created_at: new Date(),
				updated_at: new Date()
			};

			const claimed = await db
				.transaction(async (tx) => {
					await tx.insert(table.users).values(newUser);
					if (await markInvitationTokenAsUsed(tx, token, userId)) return true;
					tx.rollback();
				})
				.catch((err: unknown) => {
					if (err instanceof TransactionRollbackError) return false;
					throw err;
				});
			if (!claimed) return fail(400, { message: "This invitation link has already been used" });
		} catch (error) {
			console.error("Registration error:", error);
			return fail(500, { message: "Failed to create account. Please try again." });
		}

		const loginParams = new URLSearchParams({
			registered: "1",
			email
		});
		throw redirect(302, `/login?${loginParams.toString()}`);
	}
};
