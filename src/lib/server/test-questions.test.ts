import { describe, expect, it } from "vitest";
import type { IbcTestQuestion } from "$lib/server/db/schema";
import { starterQuestions } from "../../../scripts/ibc-test-starter-questions";
import {
	gradeTest,
	parseQuestionForm,
	readAnswers,
	testVersion,
	toPublicQuestion
} from "./test-questions";

const question = (id: string, correct_option: number): IbcTestQuestion => ({
	id,
	sort_order: 1,
	question: `Question ${id}`,
	options: ["Ale", "Lager", "Stout"],
	correct_option,
	explanation: "Because.",
	active: true,
	created_at: new Date(0),
	updated_at: new Date(0)
});
const questions = [question("a", 0), question("b", 2)];

function formOf(fields: [string, string][]) {
	const data = new FormData();
	for (const [k, v] of fields) data.append(k, v);
	return data;
}

describe("taking the test", () => {
	it("does not reveal the answer or explanation beforehand", () => {
		expect(toPublicQuestion(questions[0])).toEqual({
			id: "a",
			question: "Question a",
			options: ["Ale", "Lager", "Stout"]
		});
	});

	it("passes only when every answer is right", () => {
		const grade = (a: string, b: string) => {
			const answers = readAnswers(
				questions,
				formOf([
					["question_a", a],
					["question_b", b]
				])
			);
			return gradeTest(questions, answers!);
		};
		expect(grade("0", "2")).toMatchObject({ score: 2, passed: true });
		const failed = grade("0", "1");
		expect(failed).toMatchObject({ score: 1, passed: false });
		expect(failed.results[1]).toMatchObject({
			correct: false,
			userAnswer: "Lager",
			correctAnswer: "Stout"
		});
	});

	it("notices edited wording or answers, but not a reorder", () => {
		const [a, b] = questions;
		const version = testVersion([a, b]);
		expect(testVersion([b, a])).toBe(version);
		expect(testVersion([{ ...a, options: ["Lager", "Ale", "Stout"] }, b])).not.toBe(version);
		expect(testVersion([{ ...a, question: "New wording" }, b])).not.toBe(version);
		expect(testVersion([a])).not.toBe(version);
	});

	it("keeps the correct answer out of the version sent to the browser", () => {
		const [a, b] = questions;
		expect(testVersion([{ ...a, correct_option: 1 }, b])).toBe(testVersion([a, b]));
	});

	it("never passes a test with no questions", () => {
		expect(gradeTest([], new Map()).passed).toBe(false);
	});

	it.each([
		["a missing answer", [["question_a", "0"]]],
		[
			"an answer that does not exist",
			[
				["question_a", "0"],
				["question_b", "3"]
			]
		],
		[
			"text instead of a number",
			[
				["question_a", "0"],
				["question_b", ""]
			]
		]
	] as [string, [string, string][]][])("rejects %s", (_label, fields) => {
		expect(readAnswers(questions, formOf(fields))).toBeNull();
	});
});

describe("question form", () => {
	const fields = (options: string[], correct?: string, text = " Best beer? ") =>
		formOf([
			["question", text],
			...options.map((o): [string, string] => ["option", o]),
			...(correct === undefined ? [] : [["correct_option", correct] as [string, string]]),
			["explanation", " "]
		]);

	it("trims text and stores a blank explanation as null", () => {
		expect(parseQuestionForm(fields([" Ale ", "Lager"], "1"))).toEqual({
			ok: true,
			value: {
				question: "Best beer?",
				options: ["Ale", "Lager"],
				correct_option: 1,
				explanation: null
			}
		});
	});

	it.each([
		["no question", fields(["Ale", "Lager"], "0", " "), "Enter the question."],
		["one answer", fields(["Ale"], "0"), "Add at least 2 answers."],
		["seven answers", fields([..."abcdefg"], "0"), "Use at most 6 answers."],
		[
			"a blank answer",
			fields(["Ale", " "], "0"),
			"Fill in every answer, or remove the blank ones."
		],
		["duplicate answers", fields(["Ale", "ale "], "0"), "Two answers are the same."],
		["no correct answer", fields(["Ale", "Lager"]), "Choose the correct answer."],
		["a correct answer out of range", fields(["Ale", "Lager"], "2"), "Choose the correct answer."]
	])("rejects %s", (_label, data, message) => {
		expect(parseQuestionForm(data)).toEqual({ ok: false, message });
	});
});

it("starter questions meet the same rules as the form", () => {
	for (const q of starterQuestions) {
		const data = formOf([
			["question", q.question],
			...q.options.map((o): [string, string] => ["option", o]),
			["correct_option", String(q.correctAnswer)],
			["explanation", q.explanation ?? ""]
		]);
		expect(parseQuestionForm(data)).toMatchObject({ ok: true });
	}
});
