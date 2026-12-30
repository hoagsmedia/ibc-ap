import { z } from "zod";
import { PASSWORD_MAX_LENGTH } from "$lib/password-limits";

export const profileSchema = z.object({
	name: z
		.string()
		.min(2, "Name must be at least 2 characters")
		.max(100, "Name must be less than 100 characters")
		.trim(),
	phone: z
		.string()
		.optional()
		.transform((val) => (val?.trim() === "" ? null : val?.trim())),
	address: z
		.string()
		.optional()
		.transform((val) => (val?.trim() === "" ? null : val?.trim())),
	bio: z
		.string()
		.optional()
		.transform((val) => (val?.trim() === "" ? null : val?.trim())),
	hobbies: z
		.string()
		.optional()
		.transform((val) => (val?.trim() === "" ? null : val?.trim())),
	likes: z
		.string()
		.optional()
		.transform((val) => (val?.trim() === "" ? null : val?.trim()))
});

/** Passwords are kept exactly as typed: sign-in does not trim, so trimming here would lock people out. */
export const updatePasswordSchema = z
	.object({
		currentPassword: z
			.string()
			.min(6, "Current password must be at least 6 characters")
			.max(
				PASSWORD_MAX_LENGTH,
				`Current password must be at most ${PASSWORD_MAX_LENGTH} characters`
			),
		confirmPassword: z
			.string()
			.min(6, "Confirm password must be at least 6 characters")
			.max(
				PASSWORD_MAX_LENGTH,
				`Confirm password must be at most ${PASSWORD_MAX_LENGTH} characters`
			),
		newPassword: z
			.string()
			.min(6, "New password must be at least 6 characters")
			.max(PASSWORD_MAX_LENGTH, `New password must be at most ${PASSWORD_MAX_LENGTH} characters`)
	})
	.refine((data) => data.newPassword === data.confirmPassword, {
		message: "New password and confirm password must match",
		path: ["confirmPassword"]
	});

export type UpdatePasswordSchema = typeof updatePasswordSchema;
export type ProfileSchema = typeof profileSchema;
