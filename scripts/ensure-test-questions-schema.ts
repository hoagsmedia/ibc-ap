/**
 * Creates `ibc_test_questions` if missing and fills it with the starter questions when it is empty.
 * Safe to run on every Vercel build: admins can't remove the last question, so an empty table was
 * never filled, and a table with questions is left alone.
 */
import dotenv from "dotenv";
import path from "path";
import postgres from "postgres";
import { starterQuestions } from "./ibc-test-starter-questions";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), override: true });

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("DATABASE_URL is not set. Skipping test questions schema ensure.");
	process.exit(0);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });

async function main() {
	// One transaction, so a failed build never leaves a half-filled test.
	const filled = await sql.begin(async (tx) => {
		await tx`CREATE TABLE IF NOT EXISTS public.ibc_test_questions (
			id text PRIMARY KEY NOT NULL,
			sort_order integer NOT NULL,
			question text NOT NULL,
			options jsonb NOT NULL,
			correct_option smallint NOT NULL,
			explanation text,
			active boolean NOT NULL DEFAULT true,
			created_at timestamptz NOT NULL DEFAULT now(),
			updated_at timestamptz NOT NULL DEFAULT now(),
			CONSTRAINT ibc_test_questions_correct_option_check
				CHECK (correct_option >= 0 AND correct_option < jsonb_array_length(options))
		)`;
		const [existing] = await tx`SELECT 1 FROM public.ibc_test_questions LIMIT 1`;
		if (existing) return false;

		for (const [index, q] of starterQuestions.entries()) {
			await tx`INSERT INTO public.ibc_test_questions
				(id, sort_order, question, options, correct_option, explanation)
				VALUES (${`starter-${q.id}`}, ${index + 1}, ${q.question}, ${tx.json(q.options)},
					${q.correctAnswer}, ${q.explanation ?? null})`;
		}
		return true;
	});
	console.log(
		filled
			? `ibc_test_questions ensured with ${starterQuestions.length} starter questions.`
			: "ibc_test_questions ensured; existing questions left as they are."
	);
}

main()
	.then(() => sql.end())
	.catch((err: unknown) => {
		console.error(
			"test questions schema ensure failed:",
			err instanceof Error ? err.message : String(err)
		);
		process.exit(1);
	});
