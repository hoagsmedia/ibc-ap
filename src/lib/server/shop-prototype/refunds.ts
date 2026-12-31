import { z } from "zod";
import { checkoutService } from "./checkout";
import { ShopError } from "./catalog";
import type { Ledger } from "./ledger";
import type { StaffOrder } from "./staff";

const refundId = z.string().regex(/^re_[a-zA-Z0-9_]+$/);
const refundSchema = z.object({
	id: refundId,
	object: z.literal("refund"),
	currency: z.literal("usd"),
	amount: z.number().int().positive(),
	payment_intent: z.string(),
	metadata: z.object({ ibc_attempt: z.string().uuid() }),
	status: z.enum(["pending", "requires_action", "succeeded", "failed", "canceled"])
});
function total(order: StaffOrder) {
	return order.items.reduce((sum, item) => sum + item.cents * item.quantity, 0);
}
export function paymentOperations(
	db: Ledger,
	secret: string,
	invalidate: () => void,
	send = fetch
) {
	const checkout = checkoutService(db, secret, invalidate, send);
	async function request(path: string, body?: URLSearchParams) {
		const res = await send("https://api.stripe.com/v1/refunds" + path, {
			method: body ? "POST" : "GET",
			body,
			redirect: "error",
			signal: AbortSignal.timeout(8000),
			headers: {
				Authorization: "Bearer " + secret,
				"Stripe-Version": "2026-12-16.endive",
				...(body ? { "Idempotency-Key": "ibc-refund-" + body.get("metadata[ibc_attempt]") } : {})
			}
		});
		if (!res.ok)
			throw new ShopError(
				"Refund not verified. Refresh the order and check Stripe before retrying."
			);
		return refundSchema.parse(await res.json());
	}
	async function apply(refund: z.infer<typeof refundSchema>, attempt: string) {
		const order = await db.find(attempt);
		if (
			!order ||
			refund.metadata.ibc_attempt !== attempt ||
			order.payment_intent !== refund.payment_intent ||
			total(order) !== refund.amount
		)
			throw new Error("Refund did not match the paid order");
		const status =
			refund.status === "succeeded"
				? "succeeded"
				: ["failed", "canceled"].includes(refund.status)
					? "failed"
					: "pending";
		if (await db.applyRefund(attempt, refund.id, status)) invalidate();
		return (await db.find(attempt)).refund_status;
	}
	async function reconcileRefund(id: string) {
		const refund = await request("/" + refundId.parse(id));
		if (refund.id !== id) throw new Error("Refund mismatch");
		return apply(refund, refund.metadata.ibc_attempt);
	}
	async function refund(attempt: string, actor: string, stage: StaffOrder["fulfillment"]) {
		const prior = await db.find(attempt);
		if (!prior || prior.state !== "paid" || !prior.session_id)
			throw new ShopError("Only paid orders can be refunded.");
		if (!prior.payment_intent) await checkout.reconcile(prior.session_id);
		const order = await db.beginRefund(attempt, actor, stage);
		if (order.refund_id) return reconcileRefund(order.refund_id);
		const body = new URLSearchParams({
			payment_intent: order.payment_intent!,
			amount: String(total(order)),
			"metadata[ibc_attempt]": attempt
		});
		return apply(await request("", body), attempt);
	}
	async function sweep() {
		const results = await Promise.allSettled(
			(await db.due()).map((order) =>
				order.refund_status === "pending"
					? reconcileRefund(order.refund_id!)
					: checkout.recover(order.attempt)
			)
		);
		return results.filter((r) => r.status === "rejected").length;
	}
	return { refund, reconcileRefund, sweep, recover: checkout.recover };
}
