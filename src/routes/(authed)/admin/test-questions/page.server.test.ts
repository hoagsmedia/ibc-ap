import { isRedirect } from "@sveltejs/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = {
	listQuestions: vi.fn(),
	getQuestion: vi.fn(),
	createQuestion: vi.fn(),
	updateQuestion: vi.fn(),
	deleteQuestion: vi.fn(),
	moveQuestion: vi.fn(),
	setQuestionActive: vi.fn(),
	parseQuestionForm: vi.fn()
};
vi.mock("$lib/server/test-questions", () => store);

const list = await import("./+page.server");
const create = await import("./create/+page.server");
const edit = await import("./[id]/edit/+page.server");

// Synthetic users only.
const users = [
	["a signed-out visitor", null, "/login"],
	["a guest", { id: "g", role: "guest", account_active: false }, "/"],
	["a member", { id: "m", role: "member", account_active: true }, "/"]
] as const;

const handlers: [string, (event: never) => unknown][] = [
	["list page", list.load],
	["create page", create.load],
	["edit page", edit.load],
	["move", list.actions.move],
	["setActive", list.actions.setActive],
	["delete", list.actions.delete],
	["create", create.actions.default],
	["edit", edit.actions.default]
];

function event(user: unknown, fields: Record<string, string> = {}) {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return {
		locals: { user, session: null },
		params: { id: "q1" },
		request: new Request("http://test.local/admin/test-questions", { method: "POST", body })
	} as never;
}

beforeEach(() => vi.clearAllMocks());

describe.each(users)("%s", (_label, user, location) => {
	it.each(handlers)("cannot use: %s", async (_name, handler) => {
		const thrown = await Promise.resolve()
			.then(() => handler(event(user, { id: "q1", direction: "up", active: "false" })))
			.then(
				() => null,
				(err: unknown) => err
			);
		expect(isRedirect(thrown) && thrown.location).toBe(location);
		for (const fn of Object.values(store)) expect(fn).not.toHaveBeenCalled();
	});
});

describe("an admin", () => {
	const admin = { id: "a", role: "admin", account_active: true };

	it("is told why the last question cannot be removed", async () => {
		store.deleteQuestion.mockResolvedValue(false);
		expect(await list.actions.delete(event(admin, { id: "q1" }))).toMatchObject({
			status: 400,
			data: { message: expect.stringContaining("at least one question") }
		});
	});

	it("gets a clear error when saving a question someone else deleted", async () => {
		store.parseQuestionForm.mockReturnValue({ ok: true, value: {} });
		store.updateQuestion.mockResolvedValue(false);
		expect(await edit.actions.default(event(admin))).toMatchObject({ status: 404 });
	});
});
