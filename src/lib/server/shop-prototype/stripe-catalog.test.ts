import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStripeCatalog } from "./stripe-catalog";
import { makeCheckoutParams } from "./stripe";
const cache = vi.hoisted(() => ({ read: vi.fn(), del: vi.fn() }));
vi.mock("$lib/server/redis", () => ({ readThroughJson: cache.read, deleteCachedJson: cache.del }));

type Price = {
	id: string;
	product: string;
	currency: "usd";
	unit_amount: number;
	type: "one_time";
	active: boolean;
	livemode: false;
};
type Entry = {
	id: string;
	name: string;
	description: string;
	images: string[];
	active: boolean;
	livemode: false;
	metadata: Record<string, string>;
	default_price: Price;
};
function fakeStripe() {
	const products = new Map<string, Entry>();
	const prices = new Map<string, Price>();
	let writes = 0,
		sequence = 0,
		pages = 0;
	const makePrice = (product: string, amount: number): Price => {
		const p = {
			id: "price_" + ++sequence,
			product,
			currency: "usd" as const,
			unit_amount: amount,
			type: "one_time" as const,
			active: true,
			livemode: false as const
		};
		prices.set(p.id, p);
		return p;
	};
	const mk = (p: URLSearchParams, id: string, price: Price, prior?: Entry): Entry => {
		const metadata = { ...(prior?.metadata ?? {}) };
		for (const [k, v] of p) if (k.startsWith("metadata[")) metadata[k.slice(9, -1)] = v;
		return {
			id,
			name: p.get("name") ?? prior?.name ?? "",
			description: p.get("description") ?? prior?.description ?? "",
			images: p.has("images[0]")
				? [p.get("images[0]")!]
				: p.has("images")
					? []
					: (prior?.images ?? []),
			active: true,
			livemode: false,
			metadata,
			default_price: price
		};
	};
	const fetcher = vi.fn<typeof fetch>(async (raw, init) => {
		const url = new URL(String(raw));
		const path = url.pathname;
		const p = init?.body instanceof URLSearchParams ? init.body : new URLSearchParams();
		if (init?.method === "POST") {
			writes++;
			if (path === "/v1/products") {
				const id = p.get("id")!;
				if (products.has(id)) return new Response("", { status: 400 });
				const product = mk(p, id, makePrice(id, Number(p.get("default_price_data[unit_amount]"))));
				products.set(id, product);
				return Response.json(product);
			}
			if (path === "/v1/prices")
				return Response.json(makePrice(p.get("product")!, Number(p.get("unit_amount"))));
			if (path.startsWith("/v1/products/")) {
				const id = path.split("/").at(-1)!,
					prior = products.get(id)!;
				const newPrice = prices.get(p.get("default_price") ?? "") ?? prior.default_price;
				const entry = mk(p, id, newPrice, prior);
				products.set(id, entry);
				return Response.json(entry);
			}
			return new Response("", { status: 400 });
		}
		if (path === "/v1/products") {
			pages++;
			return Response.json({
				data: [{ id: "prod_other", metadata: { purpose: "unrelated" } }, ...products.values()],
				has_more: false
			});
		}
		const entry = products.get(path.split("/").at(-1)!);
		return entry ? Response.json(entry) : new Response("", { status: 404 });
	});
	return { fetcher, products, prices, writes: () => writes, pages: () => pages };
}

const testProduct = {
	name: "Club Hoodie",
	description: "Sample hoodie",
	category: "Apparel",
	image: "https://example.invalid/hoodie.png",
	priceCents: 5200,
	variants: [
		{ id: "m", label: "Medium", stock: 2 },
		{ id: "l", label: "Large", stock: 3 }
	]
};
beforeEach(() => {
	const data = new Map();
	cache.read.mockReset().mockImplementation(async ({ keyParts, loader }) => {
		const k = JSON.stringify(keyParts);
		if (!data.has(k)) data.set(k, await loader());
		return structuredClone(data.get(k));
	});
	cache.del.mockReset().mockImplementation(async (_n, k) => data.delete(JSON.stringify(k)));
});
afterEach(() => vi.restoreAllMocks());
describe("Stripe-first sandbox catalog", () => {
	it("refuses non-test credentials before calling Stripe", () => {
		const f = fakeStripe();
		expect(() => createStripeCatalog("sk_live_fake", f.fetcher)).toThrow(/sandbox key/);
		expect(f.fetcher).not.toHaveBeenCalled();
	});
	it("creates verified Stripe products per variant, with real product fields and default Prices", async () => {
		const f = fakeStripe(),
			shop = createStripeCatalog("rk_test_synthetic", f.fetcher);
		expect(await shop.list()).toEqual([]);
		const result = await shop.save(testProduct, undefined, "attempt-one");
		expect(result.id).toBe("attempt-one");
		expect(f.products.size).toBe(2);
		expect(f.prices.size).toBe(2);
		for (const p of f.products.values()) {
			expect(p.description).toBe("Sample hoodie");
			expect(p.images).toEqual(["https://example.invalid/hoodie.png"]);
			expect(p.default_price.unit_amount).toBe(5200);
			expect(p.metadata.ibc_catalog).toBe("ibc-merch-sandbox-v1");
		}
		const shown = (await shop.list())[0];
		expect(shown.variants.reduce((n, v) => n + v.stock, 0)).toBe(5);
		expect(cache.del).toHaveBeenCalled();
	});
	it("reuses cached browse reads, skips Stripe writes for stock-only edits, and uses new immutable Prices for price edits", async () => {
		const f = fakeStripe(),
			shop = createStripeCatalog("rk_test_synthetic", f.fetcher);
		await shop.save(testProduct, undefined, "first");
		const first = await shop.list(),
			count = f.pages();
		await shop.list();
		expect(f.pages()).toBe(count);
		const before = f.writes();
		await shop.save(
			{ ...testProduct, variants: testProduct.variants.map((v) => ({ ...v, stock: 6 })) },
			first[0].id,
			"stock"
		);
		expect(f.writes()).toBe(before);
		await shop.save({ ...testProduct, priceCents: 5400 }, first[0].id, "reprice");
		expect(f.prices.size).toBe(4);
		expect((await shop.list())[0].priceCents).toBe(5400);
		expect(f.products.size).toBe(2);
	});
	it("checkout bypasses Redis and uses the current persistent Price ID, not client amounts", async () => {
		const f = fakeStripe(),
			shop = createStripeCatalog("rk_test_synthetic", f.fetcher);
		await shop.save(testProduct, undefined, "first");
		const before = await shop.list();
		const selected = [...f.products.values()].find((p) => p.metadata.ibc_variant === "m")!;
		const qty = [{ productId: before[0].id, variantId: "m", quantity: 2, priceCents: 1 }];
		const lines = await shop.validateCart(qty);
		expect(lines[0].stripePriceId).toBe(selected.default_price.id);
		const params = makeCheckoutParams(lines, "http://localhost:5173");
		expect(params.get("line_items[0][price]")).toBe(selected.default_price.id);
		expect(params.has("line_items[0][price_data][unit_amount]")).toBe(false);
		await expect(shop.validateCart([{ ...qty[0], quantity: 3 }])).rejects.toThrow(/available/);
		// A remote edit must not leave checkout using a previously cached SKU.
		selected.default_price.active = false;
		await expect(shop.validateCart(qty)).rejects.toThrow(/Unexpected Stripe sandbox product/);
	});
	it("restarts with durable product details but zero safe available stock", async () => {
		const f = fakeStripe(),
			shop = createStripeCatalog("rk_test_synthetic", f.fetcher);
		await shop.save(testProduct, undefined, "first");
		const restarted = createStripeCatalog("rk_test_synthetic", f.fetcher);
		const p = (await restarted.list())[0];
		expect(p.name).toBe("Club Hoodie");
		expect(p.variants.every((v) => v.stock === 0)).toBe(true);
		await expect(
			restarted.validateCart([{ productId: p.id, variantId: "m", quantity: 1 }])
		).rejects.toThrow(/available/);
	});
	it("retries the same add without duplicating variants or prices", async () => {
		const f = fakeStripe(),
			shop = createStripeCatalog("rk_test_synthetic", f.fetcher);
		await shop.save(testProduct, undefined, "retry");
		await shop.save(testProduct, undefined, "retry");
		expect(f.products.size).toBe(2);
		expect(f.prices.size).toBe(2);
		await expect(
			shop.save({ ...testProduct, variants: [testProduct.variants[0]] }, "retry", "remove")
		).rejects.toThrow(/archive variants separately/);
	});
});
