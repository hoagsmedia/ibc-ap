import { isRedirect } from "@sveltejs/kit";
import { beforeEach, expect, it, vi } from "vitest";

const { rebuild, rows } = vi.hoisted(() => ({
	rebuild: vi.fn(),
	rows: { before: [] as unknown[], after: [] as unknown[] }
}));
vi.mock("$lib/server/public-events", async (original) => ({
	...(await original<typeof import("$lib/server/public-events")>()),
	rebuildPublicEvents: rebuild
}));
vi.mock("uploadthing/server", () => ({ UTApi: class {} }));
vi.mock("$lib/server/db/index.js", () => {
	const returning = async () => rows.after;
	const where = () => ({ returning, limit: async () => rows.before });
	return {
		db: {
			select: () => ({ from: () => ({ where }) }),
			update: () => ({ set: () => ({ where }) }),
			delete: () => ({ where }),
			insert: () => ({ values: () => ({ returning }) })
		}
	};
});

import { actions } from "./+page.server";
import { actions as createActions } from "./create/+page.server";
import { actions as editActions } from "./[id]/edit/+page.server";

const shown = { id: "e1", img: null, is_published: 1, members_only: false, event_date: new Date() };
const membersOnly = { ...shown, members_only: true };
const draft = { ...shown, is_published: 0 };

const request = (fields: Record<string, string>, role = "admin") => ({
	locals: { user: { id: "u1", role } },
	params: { id: "e1" },
	request: new Request("http://test.local/", { method: "POST", body: new URLSearchParams(fields) })
});
const form = {
	title: "T",
	description: "D",
	content: "C",
	event_date: "2027-01-01T18:00",
	location: "L"
};
async function redirectOf(result: unknown) {
	const thrown = await Promise.resolve(result).catch((err: unknown) => err);
	return isRedirect(thrown) ? thrown.location : thrown;
}

beforeEach(() => {
	rebuild.mockReset().mockResolvedValue("updating");
	rows.before = [];
	rows.after = [];
});

it.each([
	["publishing", shown, "0", 1],
	["unpublishing", draft, "1", 1],
	["publishing a members-only event", membersOnly, "0", 0]
])(
	"%s rebuilds the public page only when it changes",
	async (_name, after, currentStatus, times) => {
		rows.after = [after];
		const result = await actions.togglePublish(request({ eventId: "e1", currentStatus }) as never);
		expect(rebuild).toHaveBeenCalledTimes(times);
		expect(result).toMatchObject({ success: true, publicPage: times ? "updating" : undefined });
	}
);

it.each([
	["public event", shown, 1],
	["draft", draft, 0]
])("deleting a %s", async (_name, deleted, times) => {
	rows.after = [deleted];
	await actions.delete(request({ eventId: "e1" }) as never);
	expect(rebuild).toHaveBeenCalledTimes(times);
});

it.each([
	["made members-only", shown, membersOnly, 1],
	["made public", draft, shown, 1],
	["still a draft", draft, draft, 0]
])("editing an event that is %s", async (_name, before, after, times) => {
	rows.before = [before];
	rows.after = [after];
	const to = await redirectOf(editActions.default(request(form) as never));
	expect(rebuild).toHaveBeenCalledTimes(times);
	expect(to).toBe(times ? "/admin/events?publicPage=updating" : "/admin/events");
});

it("passes a failed rebuild on after creating a public event", async () => {
	rebuild.mockResolvedValue("failed");
	rows.after = [shown];
	const to = await redirectOf(createActions.default(request(form) as never));
	expect(to).toBe("/admin/events?publicPage=failed");
});

it("doesn't let a member start a rebuild", async () => {
	const result = await actions.rebuildPublicPage(request({}, "member") as never);
	expect(result).toMatchObject({ status: 403 });
	expect(rebuild).not.toHaveBeenCalled();
});
