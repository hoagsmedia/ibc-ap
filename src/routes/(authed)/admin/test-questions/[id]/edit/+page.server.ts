import { error, fail, redirect } from "@sveltejs/kit";
import { requireAdmin } from "$lib/server/authz";
import { getQuestion, parseQuestionForm, updateQuestion } from "$lib/server/test-questions";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params }) => {
	requireAdmin(locals);
	const question = await getQuestion(params.id);
	if (!question) error(404, "Question not found");
	return { question };
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const parsed = parseQuestionForm(await request.formData());
		if (!parsed.ok) return fail(400, { message: parsed.message });
		if (!(await updateQuestion(params.id, parsed.value))) {
			return fail(404, { message: "This question was deleted. Go back to the list." });
		}
		redirect(303, "/admin/test-questions");
	}
};
