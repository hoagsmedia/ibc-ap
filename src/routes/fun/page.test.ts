import { expect, it, vi } from "vitest";
import { load } from "./+page";

it("never marks the page as cacheable, since it can hold the signed-in user", async () => {
	const setHeaders = vi.fn();
	const fetch = vi.fn(async () => Response.json({ year: 1933, text: "Beer is back" }));
	const data = await load({ fetch, setHeaders } as never);
	expect(data).toMatchObject({ onThisDay: { year: 1933 } });
	expect(setHeaders).not.toHaveBeenCalled();
});
