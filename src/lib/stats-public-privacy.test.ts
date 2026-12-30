import { expect, it } from "vitest";
import { statsPublicMemberLabel } from "./stats-public-privacy";

it.each([
	["Sample Surname", "Sample"],
	["Mary Ann Surname", "Mary Ann"],
	["Sample Surname Jr", "Sample"],
	["Sample Surname, Jr.", "Sample"],
	["Sample Surname III", "Sample"],
	["Sample Surname #123-1Nov17", "Sample"],
	["  Sample   Surname ", "Sample"],
	["Sample", "Sample"],
	["Sample #12", "Sample"],
	["", ""]
])("%s becomes %s", (label, shown) => expect(statsPublicMemberLabel(label)).toBe(shown));
