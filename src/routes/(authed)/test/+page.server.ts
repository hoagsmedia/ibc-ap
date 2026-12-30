import type { PageServerLoad, Actions } from "./$types";
import { fail, redirect } from "@sveltejs/kit";
import { db } from "$lib/server/db";
import { users } from "$lib/server/db/schema";
import { canTakeIbcTest, requiresIbcTest } from "$lib/ibc-test";
import {
	gradeTest,
	listActiveQuestions,
	readAnswers,
	toPublicQuestion
} from "$lib/server/test-questions";
import { eq } from "drizzle-orm";

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) {
		return fail(401);
	}

	// If user does not need the test (passed, or full member), redirect unless showing post-pass UI
	const justPassed = url.searchParams.get("passed") === "true";
	if (!requiresIbcTest(locals.user) && !justPassed) {
		throw redirect(302, "/dashboard");
	}
	if (!canTakeIbcTest(locals.user) && !justPassed) {
		throw redirect(302, "/dashboard?restricted=test");
	}

	return {
		user: locals.user,
		questions: (await listActiveQuestions()).map(toPublicQuestion)
	};
};

export const actions: Actions = {
	submitTest: async ({ locals, request }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in to take the test" });
		}

		if (!requiresIbcTest(locals.user)) {
			return fail(400, {
				message:
					locals.user.role === "member"
						? "Members do not need to take this test"
						: "You have already passed the test"
			});
		}
		if (!canTakeIbcTest(locals.user)) {
			return fail(403, {
				message: "You must log three meeting dates on your dashboard before taking the IBC test."
			});
		}

		const formData = await request.formData();
		const questions = await listActiveQuestions();
		if (questions.length === 0) {
			return fail(503, { message: "The test has no questions right now. Please try again later." });
		}

		const answers = readAnswers(questions, formData);
		if (!answers) {
			return fail(400, {
				message:
					"Please answer every question. If the test was updated while you were taking it, reload the page to see the current questions."
			});
		}

		const { results, score, passed } = gradeTest(questions, answers);
		const scorePercentage = Math.round((score / questions.length) * 100);

		// If passed, update user record (keep role as guest until admin assigns MBR)
		if (passed) {
			try {
				const testPassedDate = new Date();
				await db
					.update(users)
					.set({ test_passed: testPassedDate })
					.where(eq(users.id, locals.user.id));

				// Update the locals.user for immediate reflection
				locals.user.test_passed = testPassedDate;
			} catch (error) {
				console.error("Error updating test status:", error);
				return fail(500, { message: "Error recording test results" });
			}

			// Redirect to the same page with a query parameter to show the dialog
			throw redirect(302, "/test?passed=true");
		} else {
			return {
				success: true,
				passed: false,
				score,
				total: questions.length,
				percentage: scorePercentage,
				message: `You scored ${scorePercentage}%. You need 100% to pass. Please review the club guidelines and try again.`,
				results
			};
		}
	}
};
