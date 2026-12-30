import { expect, it } from "vitest";
import { memberSchema } from "./edit-member-schema";

const member = {
	name: "Sample",
	email: "",
	dops: true,
	rung_in_date: "",
	role: "member",
	mbr: 1,
	msd: "",
	sponsor: "",
	test_passed: ""
};
const valid = (extra: object) => memberSchema.safeParse({ ...member, ...extra }).success;

it("accepts everything a member can save in their own settings", () => {
	expect(valid({ bio: "x".repeat(2000), hobbies: "x".repeat(400), likes: "x".repeat(400) })).toBe(
		true
	);
});

it("accepts a real or empty DOPS date and rejects anything else", () => {
	expect(valid({ dops_date: "2020-05-31" })).toBe(true);
	expect(valid({ dops_date: "" })).toBe(true);
	expect(valid({ dops_date: "last spring" })).toBe(false);
});
