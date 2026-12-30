import { z } from "zod";

export const kegCreditsFormSchema = z.object({
	sort_order: z.coerce.number().int(),
	member_label: z.string().min(1, "Required"),
	/** Optional member #; blank saves as null. Superforms can't read a union from a normal form post. */
	member_number: z.number().int().positive().nullable().default(null),
	credits: z.coerce.number().nonnegative(),
	is_cik: z.boolean().default(false)
});
