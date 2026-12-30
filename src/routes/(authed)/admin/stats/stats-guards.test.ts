import { isRedirect } from "@sveltejs/kit";
import { expect, it, vi } from "vitest";

const select = vi.hoisted(() => vi.fn());
vi.mock("$lib/server/db/index.js", () => ({ db: { select } }));

// SvelteKit lets a data request skip the layout, so each page has to check for itself.
it.each([
	["beer list", () => import("./beer-consumed/+page.server")],
	["beer create", () => import("./beer-consumed/create/+page.server")],
	["beer edit", () => import("./beer-consumed/[id]/edit/+page.server")],
	["keg list", () => import("./keg-credits/+page.server")],
	["keg create", () => import("./keg-credits/create/+page.server")],
	["keg edit", () => import("./keg-credits/[id]/edit/+page.server")]
])("%s page turns away a member without reading anything", async (_name, page) => {
	const { load } = await page();
	const event = {
		locals: { user: { id: "m", role: "member" } },
		params: { id: "1" },
		url: new URL("http://test.local/")
	};
	const thrown = await Promise.resolve(load(event as never)).catch((err: unknown) => err);
	expect(isRedirect(thrown) && thrown.location).toBe("/");
	expect(select).not.toHaveBeenCalled();
});
