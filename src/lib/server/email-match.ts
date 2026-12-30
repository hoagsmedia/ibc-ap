import { sql } from "drizzle-orm";
import { users } from "$lib/server/db/schema";

/** Same email regardless of capitals or stray spaces: older rows were saved exactly as typed. */
export function emailMatches(email: string) {
	return sql`lower(trim(${users.email})) = ${email.trim().toLowerCase()}`;
}
