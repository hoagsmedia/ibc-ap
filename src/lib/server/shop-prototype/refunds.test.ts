import { randomUUID } from "node:crypto";
import { describe, it, expect, vi, afterAll } from "vitest";
import { localLedger } from "./ledger";
import { paymentOperations } from "./refunds";
import { checkoutService } from "./checkout";
import { createPrototypeCatalog } from "./catalog";
import { skuId } from "./stripe-catalog";

describe.skipIf(process.env.IBC_SHOP_TEST_PORT !== "55483")("sandbox recovery and refunds", () => {
	const db = localLedger("55483");
	afterAll(() => db.close());
	async function paid() {
		const attempt = randomUUID(),
			sku = "item" + attempt,
			id = "cs_test_" + attempt.replaceAll("-", ""),
			pi = "pi_" + id;
		await db.save(new Map([[sku, 2]]));
		await db.reserve(attempt, "cart", "origin", [
			{ sku, price: "price_1", quantity: 2, cents: 600 }
		]);
		await db.settle(attempt, id, "paid", pi);
		const refund = {
			id: "re_" + id,
			object: "refund",
			payment_intent: pi,
			amount: 1200,
			currency: "usd",
			metadata: { ibc_attempt: attempt },
			status: "pending"
		};
		const send = vi.fn<typeof fetch>(async () => Response.json(refund));
		const ops = paymentOperations(db, "sk_test_fake", vi.fn(), send);
		return { attempt, sku, refund, ops, send };
	}
	it("serializes refund replays and prevents packing or refunding twice", async () => {
		const { attempt, sku, refund, ops, send } = await paid();
		expect(await ops.refund(attempt, "manager", "new")).toBe("pending");
		const opts = send.mock.calls[0][1]!;
		expect(new Headers(opts.headers).get("Idempotency-Key")).toBe("ibc-refund-" + attempt);
		expect(new URLSearchParams(String(opts.body)).get("amount")).toBe("1200");
		await expect(db.advance(attempt, "new", "manager")).rejects.toThrow();
		expect((await db.stock()).get(sku)).toBe(0);
		refund.status = "succeeded";
		await Promise.all([ops.reconcileRefund(refund.id), ops.reconcileRefund(refund.id)]);
		await expect(ops.refund(attempt, "manager", "new")).rejects.toThrow();
		expect((await db.stock()).get(sku)).toBe(2);
	});
	it("does not restock a fulfilled order or accept stale staff state", async () => {
		const { attempt, sku, refund, ops, send } = await paid();
		await db.advance(attempt, "new", "manager");
		await db.advance(attempt, "packed", "manager");
		await expect(ops.refund(attempt, "manager", "new")).rejects.toThrow();
		expect(send).not.toHaveBeenCalled();
		refund.status = "succeeded";
		expect(await ops.refund(attempt, "manager", "fulfilled")).toBe("succeeded");
		expect((await db.stock()).get(sku)).toBe(0);
	});
	it("rejects mismatched refunds and does not restock failed ones", async () => {
		const { attempt, sku, refund, ops } = await paid();
		refund.amount = 1;
		await expect(ops.refund(attempt, "manager", "new")).rejects.toThrow();
		refund.amount = 1200;
		refund.status = "failed";
		expect(await ops.reconcileRefund(refund.id)).toBe("failed");
		expect((await db.stock()).get(sku)).toBe(0);
	});
	it.each([true, false])("releases only a definitive first rejection (first=%s)", async (first) => {
		const attempt = randomUUID();
		const [line] = createPrototypeCatalog().validateCart([
			{ productId: "tee", variantId: "s", quantity: 1 }
		]);
		line.product.id = attempt;
		const sku = skuId(attempt, line.variant.id);
		await db.save(new Map([[sku, 1]]));
		const send = vi.fn<typeof fetch>(async () =>
			Response.json({ error: { type: "invalid_request_error" } }, { status: 400 })
		);
		if (!first) send.mockRejectedValueOnce(new Error("timeout"));
		const service = checkoutService(db, "sk_test_fake", vi.fn(), send);
		const start = () =>
			service.start(attempt, "http://localhost", "cart", async () => [
				{ ...line, stripePriceId: "price_1" }
			]);
		if (!first) await expect(start()).rejects.toThrow();
		await expect(start()).rejects.toThrow();
		expect((await db.find(attempt)).state).toBe(first ? "expired" : "held");
		expect((await db.stock()).get(sku)).toBe(first ? 1 : 0);
	});
	it("retains uncertain stock when a Session lookup is ambiguous or incomplete", async () => {
		const attempt = randomUUID(),
			sku = "sku" + attempt;
		await db.save(new Map([[sku, 1]]));
		await db.reserve(attempt, "cart", "origin", [
			{ sku, price: "price_1", quantity: 1, cents: 500 }
		]);
		const match = {
			id: "cs_test_one",
			livemode: false,
			client_reference_id: attempt,
			metadata: { ibc_attempt: attempt }
		};
		for (const result of [
			{ data: [], has_more: false },
			{ data: [match], has_more: true },
			{ data: [match, { ...match, id: "cs_test_two" }], has_more: false }
		]) {
			const service = checkoutService(db, "sk_test_fake", vi.fn(), async () =>
				Response.json(result)
			);
			await expect(service.recover(attempt, true)).rejects.toThrow(/unique/);
			expect((await db.find(attempt)).session_id).toBeNull();
			expect((await db.held())[sku]).toBe(1);
		}
	});
	it("settles a payment that beats a staff expiry request", async () => {
		const attempt = randomUUID(),
			sku = "sku" + attempt,
			id = "cs_test_" + attempt.replaceAll("-", "");
		await db.save(new Map([[sku, 1]]));
		await db.reserve(attempt, "cart", "origin", [
			{ sku, price: "price_1", quantity: 1, cents: 500 }
		]);
		await db.bind(attempt, id);
		let complete = false;
		const ops = paymentOperations(db, "sk_test_fake", vi.fn(), async (url, opts) => {
			if (opts?.method === "POST") {
				complete = true;
				return Response.json({}, { status: 400 });
			}
			if (String(url).includes("line_items"))
				return Response.json({
					has_more: false,
					data: [{ price: { id: "price_1" }, quantity: 1 }]
				});
			return Response.json({
				id,
				livemode: false,
				client_reference_id: attempt,
				metadata: { ibc_attempt: attempt },
				currency: "usd",
				mode: "payment",
				payment_method_types: ["card"],
				amount_total: 500,
				status: complete ? "complete" : "open",
				payment_status: complete ? "paid" : "unpaid",
				payment_intent: "pi_" + id
			});
		});
		expect(await ops.recover(attempt, true)).toBe("paid");
		expect((await db.stock()).get(sku)).toBe(0);
		expect((await db.held())[sku]).toBeUndefined();
	});
});
