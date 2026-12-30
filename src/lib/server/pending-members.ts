import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import { users } from "$lib/server/db/schema";

/**
 * Passed the test and still needs a member number. The edit form used to save "no number" as 0, so
 * 0 counts as none. Admins don't need one.
 */
export const pendingMemberWhere = () =>
	and(
		isNotNull(users.test_passed),
		or(isNull(users.mbr), eq(users.mbr, 0)),
		ne(users.role, "admin")
	);
