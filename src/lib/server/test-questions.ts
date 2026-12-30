import { createHash } from "node:crypto";
import { asc, eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "$lib/server/db";
import { ibcTestQuestions, type IbcTestQuestion } from "$lib/server/db/schema";

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

/** What someone taking the test may see before submitting: no correct answer, no explanation. */
export type PublicTestQuestion = Pick<IbcTestQuestion, "id" | "question" | "options">;

export function toPublicQuestion({ id, question, options }: IbcTestQuestion): PublicTestQuestion {
	return { id, question, options };
}

/**
 * Changes when the wording or answers change, so a test that was edited while someone was taking it
 * isn't graded against the wrong answers. Sent to the browser, so it must not cover the correct answer.
 */
export function testVersion(questions: IbcTestQuestion[]): string {
	const shown = questions.map(({ id, question, options }) => [id, question, options]);
	shown.sort(([a], [b]) => (a < b ? -1 : 1));
	return createHash("sha256").update(JSON.stringify(shown)).digest("hex");
}

export type TestResult = {
	questionId: string;
	question: string;
	correct: boolean;
	userAnswer: string;
	correctAnswer: string;
	explanation: string | null;
};

/** Reads `question_<id>` fields. Returns null unless every question has a valid option chosen. */
export function readAnswers(questions: IbcTestQuestion[], data: FormData) {
	const answers = new Map<string, number>();
	for (const { id, options } of questions) {
		const raw = data.get(`question_${id}`);
		if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
		const answer = Number(raw);
		if (answer >= options.length) return null;
		answers.set(id, answer);
	}
	return answers;
}

/** Passing takes every question right. An empty test never passes. */
export function gradeTest(questions: IbcTestQuestion[], answers: Map<string, number>) {
	const results: TestResult[] = questions.map((q) => {
		const answer = answers.get(q.id) ?? -1;
		return {
			questionId: q.id,
			question: q.question,
			correct: answer === q.correct_option,
			userAnswer: q.options[answer] ?? "",
			correctAnswer: q.options[q.correct_option],
			explanation: q.explanation
		};
	});
	const score = results.filter((r) => r.correct).length;
	return { results, score, passed: questions.length > 0 && score === questions.length };
}

const questionFormSchema = z
	.object({
		question: z.string().trim().min(1, "Enter the question.").max(500, "Question is too long."),
		options: z
			.array(
				z
					.string()
					.trim()
					.min(1, "Fill in every answer, or remove the blank ones.")
					.max(300, "Answer is too long.")
			)
			.min(MIN_OPTIONS, `Add at least ${MIN_OPTIONS} answers.`)
			.max(MAX_OPTIONS, `Use at most ${MAX_OPTIONS} answers.`),
		correct_option: z.coerce
			.number({ message: "Choose the correct answer." })
			.int("Choose the correct answer.")
			.min(0, "Choose the correct answer."),
		explanation: z
			.string()
			.trim()
			.max(1000, "Explanation is too long.")
			.transform((v) => v || null)
	})
	.refine((q) => new Set(q.options.map((o) => o.toLowerCase())).size === q.options.length, {
		message: "Two answers are the same."
	})
	.refine((q) => q.correct_option < q.options.length, { message: "Choose the correct answer." });

export type QuestionInput = z.infer<typeof questionFormSchema>;

export function parseQuestionForm(
	data: FormData
): { ok: true; value: QuestionInput } | { ok: false; message: string } {
	const parsed = questionFormSchema.safeParse({
		question: data.get("question") ?? "",
		options: data.getAll("option"),
		// Number(null) is 0, so a missing choice must not reach the coercion.
		correct_option: data.get("correct_option") ?? "none",
		explanation: data.get("explanation") ?? ""
	});
	return parsed.success
		? { ok: true, value: parsed.data }
		: { ok: false, message: parsed.error.issues[0].message };
}

const inOrder = [asc(ibcTestQuestions.sort_order), asc(ibcTestQuestions.created_at)];

export function listQuestions(): Promise<IbcTestQuestion[]> {
	return db
		.select()
		.from(ibcTestQuestions)
		.orderBy(...inOrder);
}

export function listActiveQuestions(): Promise<IbcTestQuestion[]> {
	return db
		.select()
		.from(ibcTestQuestions)
		.where(eq(ibcTestQuestions.active, true))
		.orderBy(...inOrder);
}

export async function getQuestion(id: string): Promise<IbcTestQuestion | undefined> {
	const [row] = await db
		.select()
		.from(ibcTestQuestions)
		.where(eq(ibcTestQuestions.id, id))
		.limit(1);
	return row;
}

export async function createQuestion(value: QuestionInput): Promise<void> {
	const [last] = await db.select({ n: max(ibcTestQuestions.sort_order) }).from(ibcTestQuestions);
	await db
		.insert(ibcTestQuestions)
		.values({ id: crypto.randomUUID(), sort_order: (last?.n ?? 0) + 1, ...value });
}

/** False when the question no longer exists. */
export async function updateQuestion(id: string, value: QuestionInput): Promise<boolean> {
	const rows = await db
		.update(ibcTestQuestions)
		.set({ ...value, updated_at: new Date() })
		.where(eq(ibcTestQuestions.id, id))
		.returning({ id: ibcTestQuestions.id });
	return rows.length > 0;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** One admin change at a time, so two admins can't each remove "the other" last question. */
async function lockForChanges(tx: Tx): Promise<void> {
	await tx.execute(sql`LOCK TABLE ${ibcTestQuestions} IN SHARE ROW EXCLUSIVE MODE`);
}

async function hasOtherActive(tx: Tx, id: string): Promise<boolean> {
	const active = await tx
		.select({ id: ibcTestQuestions.id })
		.from(ibcTestQuestions)
		.where(eq(ibcTestQuestions.active, true))
		.limit(2);
	return active.some((row) => row.id !== id);
}

/** False when this would leave the test with no questions. */
export function setQuestionActive(id: string, active: boolean): Promise<boolean> {
	return db.transaction(async (tx) => {
		await lockForChanges(tx);
		if (!active && !(await hasOtherActive(tx, id))) return false;
		await tx
			.update(ibcTestQuestions)
			.set({ active, updated_at: new Date() })
			.where(eq(ibcTestQuestions.id, id));
		return true;
	});
}

/** False when this would leave the test with no questions. */
export function deleteQuestion(id: string): Promise<boolean> {
	return db.transaction(async (tx) => {
		await lockForChanges(tx);
		if (!(await hasOtherActive(tx, id))) return false;
		await tx.delete(ibcTestQuestions).where(eq(ibcTestQuestions.id, id));
		return true;
	});
}

export function moveQuestion(id: string, direction: "up" | "down"): Promise<void> {
	return db.transaction(async (tx) => {
		await lockForChanges(tx);
		const rows = await tx
			.select({ id: ibcTestQuestions.id, sort_order: ibcTestQuestions.sort_order })
			.from(ibcTestQuestions)
			.orderBy(...inOrder);
		const from = rows.findIndex((row) => row.id === id);
		const to = direction === "up" ? from - 1 : from + 1;
		if (from < 0 || to < 0 || to >= rows.length) return;
		[rows[from], rows[to]] = [rows[to], rows[from]];
		// Usually just the two that swapped; the rest only if deletions left gaps.
		for (const [index, row] of rows.entries()) {
			if (row.sort_order === index + 1) continue;
			await tx
				.update(ibcTestQuestions)
				.set({ sort_order: index + 1 })
				.where(eq(ibcTestQuestions.id, row.id));
		}
	});
}
