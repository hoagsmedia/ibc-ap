import { z } from "zod";

export const memberSchema = z.object({
	id: z.string().optional(),
	name: z.string(),
	email: z.string(),
	phone: z.string().optional(),
	address: z.string().optional(),
	dops: z.boolean(),
	/** Date of Permanent Sobriety */
	dops_date: z
		.string()
		.refine((v) => !v || !Number.isNaN(Date.parse(v)), "Enter a date like 2020-05-31")
		.optional(),
	rung_in_date: z.string(),
	bio: z.string().optional(),
	hobbies: z.string().optional(),
	img: z.string().optional(),
	role: z.string(),
	likes: z.string().optional(),
	/** Blank means no member number yet. */
	mbr: z.number().nullable(),
	msd: z.string(),
	sponsor: z.string(),
	test_passed: z.string(),
	created_at: z.string().optional(),
	updated_at: z.string().optional()
});

// Create the superforms schema directly from the base schema
export type MemberSchema = typeof memberSchema;
