import { fail, redirect } from "@sveltejs/kit";
import { requireAdmin } from "$lib/server/authz";
import { createQuestion, parseQuestionForm } from "$lib/server/test-questions";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		requireAdmin(locals);
		const parsed = parseQuestionForm(await request.formData());
		if (!parsed.ok) return fail(400, { message: parsed.message });
		await createQuestion(parsed.value);
		redirect(303, "/admin/test-questions");
	}
};
