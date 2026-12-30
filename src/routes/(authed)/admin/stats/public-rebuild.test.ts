import { isRedirect } from "@sveltejs/kit";
import { beforeEach, expect, it, vi } from "vitest";

const { rebuild, saved } = vi.hoisted(() => ({ rebuild: vi.fn(), saved: vi.fn() }));
vi.mock("$lib/server/public-site", () => ({
	rebuildPublicPages: rebuild,
	rebuildPublicPagesAction: vi.fn()
}));
vi.mock("$lib/server/db/index.js", () => {
	const where = async () => [];
	return {
		db: {
			insert: () => ({ values: saved }),
			update: () => ({
				set: (row: unknown) => {
					saved(row);
					return { where };
				}
			}),
			delete: () => ({ where })
		}
	};
});

const beer = { keg_number: "1", gallons: "15.5" };
const keg = { sort_order: "1", member_label: "Sample Surname", member_number: "", credits: "1" };
const event = (fields: Record<string, string>) =>
	({
		locals: { user: { id: "a", role: "admin" } },
		params: { id: "1" },
		request: new Request("http://test.local/", {
			method: "POST",
			body: new URLSearchParams(fields)
		})
	}) as never;

beforeEach(() => {
	rebuild.mockReset().mockResolvedValue("failed");
	saved.mockReset();
});

it.each([
	["beer create", () => import("./beer-consumed/create/+page.server"), beer, "beer-consumed"],
	["beer edit", () => import("./beer-consumed/[id]/edit/+page.server"), beer, "beer-consumed"],
	["keg create", () => import("./keg-credits/create/+page.server"), keg, "keg-credits"],
	["keg edit", () => import("./keg-credits/[id]/edit/+page.server"), keg, "keg-credits"]
])("%s rebuilds the public page and reports the result", async (_name, page, fields, list) => {
	const { actions } = await page();
	const thrown = await Promise.resolve(actions.default(event(fields))).catch((e: unknown) => e);
	expect(rebuild).toHaveBeenCalledOnce();
	expect(isRedirect(thrown) && thrown.location).toBe(`/admin/stats/${list}?publicPage=failed`);
});

it.each([
	["beer", () => import("./beer-consumed/+page.server")],
	["keg", () => import("./keg-credits/+page.server")]
])("deleting a %s row rebuilds the public page", async (_name, page) => {
	const { actions } = await page();
	expect(await actions.delete(event({ id: "1" }))).toEqual({
		success: true,
		publicPage: "failed"
	});
	expect(rebuild).toHaveBeenCalledOnce();
});

it.each([
	["create", () => import("./keg-credits/create/+page.server")],
	["edit", () => import("./keg-credits/[id]/edit/+page.server")]
])("keg %s saves the member number, or null when it's blank", async (_name, page) => {
	const { actions } = await page();
	for (const [typed, stored] of [
		["42", 42],
		["", null]
	] as const) {
		await Promise.resolve(actions.default(event({ ...keg, member_number: typed }))).catch(() => {});
		expect(saved).toHaveBeenLastCalledWith(expect.objectContaining({ member_number: stored }));
	}
});
