import { verify } from "argon2";
import { fail, redirect } from "@sveltejs/kit";
import { eq, sql } from "drizzle-orm";
import * as auth from "$lib/server/auth";
import { canAccessPlatform } from "$lib/server/account-access";
import { PASSWORD_MAX_LENGTH } from "$lib/password-limits";
import { emailMatches } from "$lib/server/email-match";
import { db } from "$lib/server/db";
import * as table from "$lib/server/db/schema";
import {
	enforceRateLimits,
	getClientIp,
	normalizeIdentifier,
	LOGIN_IP_RULE,
	LOGIN_ACCOUNT_RULE,
	LOGIN_IDENTIFIER_RULE,
	RATE_LIMITED_MESSAGE
} from "$lib/server/rate-limit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
	if (event.locals.user && canAccessPlatform(event.locals.user)) {
		return redirect(302, "/dashboard");
	}

	const registered = event.url.searchParams.get("registered") === "1";
	const passwordResetDone = event.url.searchParams.get("reset") === "1";
	const memberRolloutActivated = event.url.searchParams.get("memberRolloutActivated") === "1";
	const email = event.url.searchParams.get("email")?.trim() ?? "";

	return {
		registered,
		passwordResetDone,
		memberRolloutActivated,
		email
	};
};

export const actions: Actions = {
	login: async (event) => {
		const formData = await event.request.formData();
		const typed = formData.get("email");
		const emailOrUsername = typeof typed === "string" ? typed.trim() : typed;
		const password = formData.get("password");

		if (!validateEmailOrUsername(emailOrUsername)) {
			return fail(400, {
				message: "Invalid email or username"
			});
		}
		if (!validatePassword(password)) {
			return fail(400, {
				message: `Invalid password (min 6, max ${PASSWORD_MAX_LENGTH} characters)`
			});
		}

		// Brute-force guard: throttle per source IP and per credential before
		// touching the DB. Fails open when Redis is not configured.
		const ip = getClientIp(event);
		const account = normalizeIdentifier(emailOrUsername);
		let rate = await enforceRateLimits([
			{ scope: "login:ip", identifier: ip, rule: LOGIN_IP_RULE },
			{ scope: "login:id", identifier: `${ip}:${account}`, rule: LOGIN_IDENTIFIER_RULE }
		]);
		// Attempts already blocked above must not use up the account's shared allowance.
		if (!rate.limited) {
			rate = await enforceRateLimits([
				{ scope: "login:account", identifier: account, rule: LOGIN_ACCOUNT_RULE }
			]);
		}
		if (rate.limited) {
			return fail(429, { message: RATE_LIMITED_MESSAGE });
		}

		const results = await db
			.select()
			.from(table.users)
			.where(
				emailOrUsername.includes("@")
					? emailMatches(emailOrUsername)
					: sql`lower(${table.users.username}) = ${emailOrUsername.toLowerCase()}`
			);

		// If two accounts differ only by capitals, the one typed exactly wins.
		const existingUser =
			results.find((u) => u.email === emailOrUsername || u.username === emailOrUsername) ??
			results.at(0);
		if (!existingUser) {
			return fail(400, { message: "Incorrect email or password" });
		}

		// Argon2 hashes are in PHC format and must start with $
		const hash = existingUser.password_hash?.trim() ?? "";
		if (!hash.startsWith("$")) {
			return fail(400, { message: "Incorrect email or password" });
		}
		const validPassword = await verify(hash, password);
		if (!validPassword) {
			return fail(400, { message: "Incorrect email or password" });
		}

		if (!canAccessPlatform(existingUser)) {
			return fail(403, {
				message:
					"Your account isn't activated for the website yet. Use the member rollout link from your email, or ask an admin to resend it."
			});
		}

		const sessionToken = auth.generateSessionToken();

		const session = await auth.createSession(sessionToken, existingUser.id);

		if (existingUser.website_first_login_at == null) {
			await db
				.update(table.users)
				.set({ website_first_login_at: new Date(), updated_at: new Date() })
				.where(eq(table.users.id, existingUser.id));
		}

		auth.setSessionTokenCookie(event, sessionToken, session.expires_at);

		throw redirect(302, "/dashboard");
	}
};

function validateEmailOrUsername(input: unknown): input is string {
	if (typeof input !== "string" || input.length < 1 || input.length > 255) return false;
	if (input.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input);
	// Username: alphanumeric, underscore, 1–64 chars
	return /^[a-zA-Z0-9_]{1,64}$/.test(input);
}

function validatePassword(password: unknown): password is string {
	return (
		typeof password === "string" && password.length >= 6 && password.length <= PASSWORD_MAX_LENGTH
	);
}
