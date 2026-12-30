import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client } from "$lib/server/db";
import {
	createQuestion,
	deleteQuestion,
	getQuestion,
	listActiveQuestions,
	listQuestions,
	moveQuestion,
	setQuestionActive,
	updateQuestion
} from "./test-questions";

// Runs only against a throwaway database you point at explicitly, with
// scripts/ensure-test-questions-schema.ts applied. It deletes every question first:
// TEST_QUESTIONS_TEST_DATABASE_URL=postgres://localhost/scratch DATABASE_URL=$TEST_QUESTIONS_TEST_DATABASE_URL
const testDb = process.env.TEST_QUESTIONS_TEST_DATABASE_URL;

describe.skipIf(!testDb || testDb !== process.env.DATABASE_URL)(
	"test questions against a test database",
	() => {
		const input = (question: string) => ({
			question,
			options: ["Yes", "No"],
			correct_option: 1,
			explanation: null
		});
		const order = async () => (await listQuestions()).map((q) => q.question);
		const idOf = async (text: string) =>
			(await listQuestions()).find((q) => q.question === text)!.id;

		beforeEach(async () => {
			await client`delete from ibc_test_questions`;
			for (const q of ["one", "two", "three"]) await createQuestion(input(q));
		});
		afterAll(() => client.end());

		it("adds questions at the end and moves them", async () => {
			expect(await order()).toEqual(["one", "two", "three"]);
			await moveQuestion(await idOf("three"), "up");
			expect(await order()).toEqual(["one", "three", "two"]);
			await moveQuestion(await idOf("one"), "up");
			await moveQuestion("missing", "down");
			expect(await order()).toEqual(["one", "three", "two"]);
		});

		it("saves edits and reports a missing question", async () => {
			const id = await idOf("two");
			expect(
				await updateQuestion(id, { ...input("two!"), options: ["A", "B", "C"], correct_option: 2 })
			).toBe(true);
			expect(await getQuestion(id)).toMatchObject({
				question: "two!",
				options: ["A", "B", "C"],
				correct_option: 2
			});
			expect(await updateQuestion("missing", input("x"))).toBe(false);
		});

		it("keeps one question even when two admins act at the same time", async () => {
			await setQuestionActive(await idOf("one"), false);
			const three = await idOf("three");
			const otherAdmin = postgres(testDb!, { max: 1 });
			let attempt: Promise<boolean> | undefined;
			await otherAdmin.begin(async (tx) => {
				await tx`update ibc_test_questions set active = false where question = 'two'`;
				attempt = deleteQuestion(three);
				// Long enough for the delete to reach the database while this change is unsaved.
				await new Promise((resolve) => setTimeout(resolve, 200));
			});
			expect(await attempt).toBe(false);
			await otherAdmin.end();
		});

		it("keeps at least one question on the test", async () => {
			expect(await setQuestionActive(await idOf("one"), false)).toBe(true);
			expect((await listActiveQuestions()).map((q) => q.question)).toEqual(["two", "three"]);
			expect(await deleteQuestion(await idOf("two"))).toBe(true);
			expect(await deleteQuestion(await idOf("three"))).toBe(false);
			expect(await setQuestionActive(await idOf("three"), false)).toBe(false);
			expect(await deleteQuestion(await idOf("one"))).toBe(true);
			expect(await order()).toEqual(["three"]);
		});
	}
);
