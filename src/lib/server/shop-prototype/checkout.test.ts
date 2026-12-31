import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it, vi, afterAll } from "vitest";
import { localLedger } from "./ledger";
import { checkoutService, verifiedEvent } from "./checkout";
import { skuId } from "./stripe-catalog";
import { createPrototypeCatalog } from "./catalog";

function event(id: string, attempt: string, type: string) {
	const raw = JSON.stringify({
		livemode: false,
		type: "checkout.session." + type,
		data: { object: { id, metadata: { ibc_attempt: attempt } } }
	});
	const t = Math.floor(Date.now() / 1000);
	const v = createHmac("sha256", "whsec_mock")
		.update(t + "." + raw)
		.digest("hex");
	return { raw, header: "t=" + t + ",v1=" + v };
}
it("rejects a tampered event and an old signature", () => {
	const { raw, header } = event("cs_test_mock", randomUUID(), "completed");
	expect(() => verifiedEvent(raw + " ", header, "whsec_mock")).toThrow();
	expect(() => verifiedEvent(raw, header.replace(/t=\d+/, "t=1"), "whsec_mock")).toThrow();
});
it("refuses a non-sandbox port", () => expect(() => localLedger("5432")).toThrow());
it("rejects arbitrary database hosts and socket paths", () => {
	for (const value of ["localhost", "/tmp", "/tmp/ibc-shop-123456/other", ""]) {
		expect(() => localLedger("55483", value)).toThrow(/private sandbox socket/);
	}
});
describe.skipIf(process.env.IBC_SHOP_TEST_PORT !== "55483")("local PostgreSQL checkout", () => {
	const db = localLedger("55483");
	afterAll(() => db.close());
	it("only one simultaneous attempt reserves the last unit, including across connections", async () => {
		const other = localLedger("55483");
		const sku = randomUUID();
		await db.save(new Map([[sku, 1]]));
		const args = [{ sku, price: "price_shirt", quantity: 1, cents: 2800 }];
		try {
			const results = await Promise.allSettled(
				[db, other].map((c) => c.reserve(randomUUID(), "bag", "origin", args))
			);
			expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
			expect((await db.stock()).get(sku)).toBe(0);
			await expect(other.save(new Map([[sku, 1]]))).rejects.toThrow(/reserved/);
		} finally {
			await other.close();
		}
	});
	it("rolls back the entire bag if the second SKU is unavailable", async () => {
		const sku = "a" + randomUUID(),
			attempt = randomUUID();
		await db.save(new Map([[sku, 1]]));
		await expect(
			db.reserve(
				attempt,
				"cart",
				"origin",
				[sku, "z" + sku].map((s) => ({ sku: s, price: "price_1", quantity: 1, cents: 2800 }))
			)
		).rejects.toThrow(/available/);
		expect(await db.find(attempt)).toBeUndefined();
		expect((await db.stock()).get(sku)).toBe(1);
	});
	it.each(["paid", "expired"])(
		"retries a timeout and applies %s once on signed replay",
		async (state) => {
			const attempt = randomUUID(),
				id = "cs_test_" + attempt.replaceAll("-", "");
			const [line] = createPrototypeCatalog().validateCart([
				{ productId: "tee", variantId: "s", quantity: 1 }
			]);
			line.product.id = attempt;
			const sku = skuId(attempt, line.variant.id);
			await db.save(new Map([[sku, 1]]));
			const validate = vi.fn(async () => [{ ...line, stripePriceId: "price_tee" }]);
			let status = "open";
			const send = vi
				.fn<typeof fetch>(async (url, options) => {
					if (options?.method === "POST")
						return Response.json({
							id,
							livemode: false,
							url: "https://checkout.stripe.com/c/pay/" + id
						});
					if (String(url).includes("line_items"))
						return Response.json({
							has_more: false,
							data: [{ price: { id: "price_tee" }, quantity: 1 }]
						});
					return Response.json({
						id,
						livemode: false,
						mode: "payment",
						status,
						payment_status: status === "complete" ? "paid" : "unpaid",
						currency: "usd",
						amount_total: 2800,
						payment_method_types: ["card"],
						client_reference_id: attempt,
						metadata: { ibc_attempt: attempt }
					});
				})
				.mockRejectedValueOnce(new Error("timeout"));
			const service = checkoutService(db, "sk_test_mock", vi.fn(), send);
			const start = () => service.start(attempt, "http://localhost", "cart", validate);
			await expect(start()).rejects.toThrow("timeout");
			expect((await db.stock()).get(sku)).toBe(0);
			await start();
			expect(validate).toHaveBeenCalledOnce();
			const [a, b] = send.mock.calls.map((c) => c[1]!);
			expect(new Headers(a.headers).get("Idempotency-Key")).toBe("ibc-checkout-" + attempt);
			expect(a.headers).toEqual(b.headers);
			expect(String(a.body)).toBe(String(b.body));
			const params = new URLSearchParams(String(a.body));
			expect(params.get("allowed_payment_method_types[0]")).toBe("card");
			expect(params.has("payment_method_types[0]")).toBe(false);
			expect(await service.reconcile(id)).toBe(false);
			expect((await db.stock()).get(sku)).toBe(0);
			expect((await db.held())[sku]).toBe(1);
			await expect(db.advance(attempt, "new", "manager")).rejects.toThrow();
			status = state === "paid" ? "complete" : "expired";
			const { raw, header } = event(id, attempt, state === "paid" ? "completed" : "expired");
			const replay = () => service.reconcile(verifiedEvent(raw, header, "whsec_mock")!.id);
			expect((await Promise.all([replay(), replay()])).sort()).toEqual([false, true]);
			expect((await db.find(attempt)).state).toBe(state);
			if (state === "paid") {
				const updates = await Promise.allSettled([
					db.advance(attempt, "new", "manager"),
					db.advance(attempt, "new", "manager")
				]);
				expect(updates.filter((u) => u.status === "fulfilled")).toHaveLength(1);
				await db.advance(attempt, "packed", "manager");
				const result = (await db.orders()).find((o) => o.attempt === attempt);
				expect(result?.fulfillment).toBe("fulfilled");
				expect(result?.items[0].name).toBe("Club Tee");
			} else await expect(db.advance(attempt, "new", "manager")).rejects.toThrow();
			expect((await db.stock()).get(sku)).toBe(state === "paid" ? 0 : 1);
		}
	);
});
