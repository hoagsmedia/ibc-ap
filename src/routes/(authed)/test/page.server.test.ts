import { isRedirect } from "@sveltejs/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ set: vi.fn(), refresh: vi.fn(), rows: [] as unknown[] }));

vi.mock("$lib/server/auth", () => ({ refreshCachedUser: saved.refresh }));
vi.mock("$lib/server/db", () => {
	const chain = {
		select: () => chain,
		from: () => chain,
		where: () => chain,
		orderBy: async () => saved.rows,
		update: () => ({ set: (v: unknown) => ({ where: async () => saved.set(v) }) })
	};
	return { db: chain };
});

const { load, actions } = await import("./+page.server");

const question = {
	id: "q1",
	question: "Best beer?",
	options: ["Ale", "Lager"],
	correct_option: 1,
	explanation: "SECRET-EXPLANATION",
	active: true
};
const prospect = () => ({
	id: "synthetic",
	role: "guest",
	test_passed: null as Date | null,
	meeting_1_date: new Date(0),
	meeting_2_date: new Date(0),
	meeting_3_date: new Date(0)
});

const url = new URL("http://test.local/test");
async function open() {
	return (await load({ locals: { user: prospect() }, url } as never)) as { version: string };
}
async function submit(version: string, answer: string) {
	const body = new FormData();
	body.set("version", version);
	body.set("question_q1", answer);
	return actions.submitTest({
		locals: { user: prospect() },
		request: new Request(url, { method: "POST", body })
	} as never);
}

beforeEach(() => {
	vi.clearAllMocks();
	saved.rows = [question];
});

describe("IBC test", () => {
	it("sends visitors to sign in", async () => {
		const thrown = await Promise.resolve(load({ locals: { user: null }, url } as never)).catch(
			(err: unknown) => err
		);
		expect(isRedirect(thrown) && thrown.location).toBe("/login");
	});

	it("does not send answers to the browser", async () => {
		const sent = JSON.stringify(await open());
		expect(sent).not.toContain("correct_option");
		expect(sent).not.toContain("SECRET-EXPLANATION");
	});

	it("records a pass and refreshes the cached login", async () => {
		const { version } = await open();
		const thrown = await submit(version, "1").catch((err: unknown) => err);
		expect(isRedirect(thrown) && thrown.location).toBe("/test?passed=true");
		expect(saved.set).toHaveBeenCalledWith({ test_passed: expect.any(Date) });
		expect(saved.refresh).toHaveBeenCalledWith("synthetic");
	});

	it("does not record a wrong answer as a pass", async () => {
		const { version } = await open();
		expect(await submit(version, "0")).toMatchObject({ passed: false, score: 0 });
		expect(saved.set).not.toHaveBeenCalled();
	});

	it("refuses answers to a test that was edited meanwhile", async () => {
		const { version } = await open();
		saved.rows = [{ ...question, options: ["Lager", "Ale"], correct_option: 0 }];
		expect(await submit(version, "1")).toMatchObject({ status: 409 });
		expect(saved.set).not.toHaveBeenCalled();
	});

	it("never passes anyone while there are no questions", async () => {
		saved.rows = [];
		const { version } = await open();
		expect(await submit(version, "0")).toMatchObject({ status: 503 });
		expect(saved.set).not.toHaveBeenCalled();
	});
});
