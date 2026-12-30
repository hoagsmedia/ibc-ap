import { fail } from "@sveltejs/kit";
import { requireAdmin } from "$lib/server/authz";
import {
	deleteQuestion,
	listQuestions,
	moveQuestion,
	setQuestionActive
} from "$lib/server/test-questions";
import type { Actions, PageServerLoad } from "./$types";

const LAST_QUESTION = "The test needs at least one question. Add or turn on another one first.";

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	return { questions: await listQuestions() };
};

export const actions: Actions = {
	move: async ({ request, locals }) => {
		requireAdmin(locals);
		const data = await request.formData();
		const id = String(data.get("id") ?? "");
		const direction = data.get("direction");
		if (!id || (direction !== "up" && direction !== "down")) {
			return fail(400, { message: "Could not move that question." });
		}
		await moveQuestion(id, direction);
	},
	setActive: async ({ request, locals }) => {
		requireAdmin(locals);
		const data = await request.formData();
		const id = String(data.get("id") ?? "");
		if (!id) return fail(400, { message: "Missing question." });
		if (!(await setQuestionActive(id, data.get("active") === "true"))) {
			return fail(400, { message: LAST_QUESTION });
		}
	},
	delete: async ({ request, locals }) => {
		requireAdmin(locals);
		const data = await request.formData();
		const id = String(data.get("id") ?? "");
		if (!id) return fail(400, { message: "Missing question." });
		if (!(await deleteQuestion(id))) return fail(400, { message: LAST_QUESTION });
	}
};
