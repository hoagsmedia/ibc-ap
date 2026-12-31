import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestCheckout, isTestSecret, makeCheckoutParams } from "./stripe";
const fake = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock("@upstash/redis", () => ({
	Redis: class {
		get = fake.get;
		set = fake.set;
		del = fake.del;
	}
}));
beforeEach(() => {
	vi.resetModules();
	vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://cache.example.invalid");
	vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "synthetic");
	vi.stubEnv("REDIS_URL", "");
	const storage = new Map();
	fake.get.mockReset().mockImplementation(async (key) => storage.get(key) ?? null);
	fake.set.mockReset().mockImplementation(async (key, value) => {
		storage.set(key, structuredClone(value));
		return "OK";
	});
	fake.del.mockReset().mockImplementation(async (key) => storage.delete(key));
});
afterEach(() => vi.unstubAllEnvs());
const catalog = async () => (await import("./catalog")).createPrototypeCatalog();
describe("merchandise prototype", () => {
	it("caches a catalog snapshot with a TTL and invalidates the old revision on save", async () => {
		const c = await catalog();
		const products = await c.list();
		expect(fake.set).toHaveBeenCalledWith(
			expect.stringContaining("shop-prototype-catalog"),
			expect.any(Array),
			{ ex: 120 }
		);
		await c.list();
		expect(fake.set).toHaveBeenCalledTimes(1);
		await c.save({ ...products[0], priceCents: 2900 }, products[0].id);
		expect(fake.del).toHaveBeenCalledOnce();
		expect((await c.list())[0].priceCents).toBe(2900);
		expect(fake.set).toHaveBeenCalledTimes(2);
	});
	it("isolates demo process keys", async () => {
		await (await catalog()).list();
		await (await catalog()).list();
		expect(fake.set.mock.calls[0][0]).not.toBe(fake.set.mock.calls[1][0]);
	});
	it("uses the authoritative price and rejects sold out / duplicated excess quantities", async () => {
		const c = await catalog(),
			p = (await c.list())[0];
		await c.save({ ...p, priceCents: 3100, variants: [{ id: "s", label: "S", stock: 2 }] }, p.id);
		expect(
			c.validateCart([{ productId: p.id, variantId: "s", quantity: 1, priceCents: 1 }])[0].product
				.priceCents
		).toBe(3100);
		expect(() =>
			c.validateCart([
				{ productId: p.id, variantId: "s", quantity: 2 },
				{ productId: p.id, variantId: "s", quantity: 1 }
			])
		).toThrow(/available/);
		expect(() => c.validateCart([{ productId: p.id, variantId: "bad", quantity: 1 }])).toThrow();
		expect(() => c.validateCart([{ productId: p.id, variantId: "s", quantity: 0 }])).toThrow();
	});
	it("uses the local source when Redis fails", async () => {
		fake.get.mockRejectedValueOnce(new Error("synthetic outage"));
		expect(await (await catalog()).list()).toHaveLength(3);
	});
	it("rejects live keys and builds Stripe line items from server values", async () => {
		const c = await catalog(),
			lines = c.validateCart([{ productId: "tee", variantId: "s", quantity: 2 }]);
		expect(isTestSecret("sk_live_fake")).toBe(false);
		const send = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					id: "cs_test_fake",
					livemode: false,
					url: "https://checkout.stripe.com/c/pay/cs_test_fake"
				}),
				{ status: 200 }
			)
		);
		const attempt = "6b111111-1111-1111-1111-111111111111";
		await expect(
			createTestCheckout(lines, "http://localhost:5173", "sk_live_fake", attempt, send)
		).rejects.toThrow();
		expect(send).not.toHaveBeenCalled();
		expect(
			makeCheckoutParams(lines, "http://localhost:5173").get(
				"line_items[0][price_data][unit_amount]"
			)
		).toBe("2800");
		expect(
			await createTestCheckout(
				lines.map((line) => ({ ...line, stripePriceId: "price_fake" })),
				"http://localhost:5173",
				"sk_test_fake",
				attempt,
				send
			)
		).toContain("checkout.stripe.com");
		expect(send).toHaveBeenCalledOnce();
		send.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					id: "cs_live_fake",
					livemode: true,
					url: "https://checkout.stripe.com/c/pay/cs_live_fake"
				}),
				{ status: 200 }
			)
		);
		await expect(
			createTestCheckout(
				lines.map((line) => ({ ...line, stripePriceId: "price_fake" })),
				"http://localhost:5173",
				"sk_test_fake",
				attempt,
				send
			)
		).rejects.toThrow();
	});
});
