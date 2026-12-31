import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ShopError, type CheckoutLine } from "./catalog";
import type { Ledger } from "./ledger";
import { skuId } from "./stripe-catalog";
import { isTestSecret, postSession, RejectedSession } from "./stripe";

const sessionId = z.string().regex(/^cs_test_[a-zA-Z0-9_]+$/);
export function checkoutService(db: Ledger, secret: string, invalidate: () => void, send = fetch) {
	if (!isTestSecret(secret)) throw new Error("Expected a test key.");
	async function start(
		attempt: string,
		origin: string,
		cart: string,
		validate: () => Promise<CheckoutLine[]>
	) {
		let order = await db.find(attempt);
		if (!order) {
			const items = (await validate()).map((line) => ({
				sku: skuId(line.product.id, line.variant.id),
				name: line.product.name,
				label: line.variant.label,
				quantity: line.quantity,
				price: z
					.string()
					.regex(/^price_[a-zA-Z0-9_]+$/)
					.parse(line.stripePriceId),
				cents: line.product.priceCents
			}));
			order = await db.reserve(attempt, cart, origin, items);
			invalidate();
		}
		// Freeze request fields across retries, including when the first POST timed out.
		if (
			order.cart !== cart ||
			order.origin !== origin ||
			order.state !== "held" ||
			Date.now() - order.created_at.getTime() >= 23 * 3600000
		)
			throw new ShopError("Checkout cannot be reused. Check the existing reservation.");
		const params = new URLSearchParams({
			mode: "payment",
			"allowed_payment_method_types[0]": "card",
			success_url: origin + "/shop-prototype?checkout=returned",
			cancel_url: origin + "/shop-prototype?checkout=cancelled",
			client_reference_id: attempt,
			"metadata[ibc_attempt]": attempt,
			expires_at: String(Math.floor(order.created_at.getTime() / 1000) + 3600)
		});
		order.items.forEach(({ price, quantity }, i) => {
			params.set("line_items[" + i + "][price]", price);
			params.set("line_items[" + i + "][quantity]", String(quantity));
		});
		const requestNumber = await db.beginCreate(attempt);
		const session = await postSession(params, secret, "ibc-checkout-" + attempt, send).catch(
			async (cause) => {
				if (
					requestNumber === 1 &&
					cause instanceof RejectedSession &&
					(await db.rejectCreate(attempt))
				) {
					invalidate();
					throw new ShopError("Stripe rejected checkout. Stock was released. Start a new bag.");
				}
				throw cause;
			}
		);
		await db.bind(attempt, sessionId.parse(session.id));
		return session.url;
	}
	async function get(path: string) {
		const res = await send(
			"https://api.stripe.com/v1/checkout/sessions" + (path.startsWith("?") ? path : "/" + path),
			{
				redirect: "error",
				headers: { Authorization: "Bearer " + secret, "Stripe-Version": "2026-12-16.endive" },
				signal: AbortSignal.timeout(8000)
			}
		);
		if (!res.ok) throw new Error("Session verification failed");
		return res.json();
	}
	async function reconcile(id: string) {
		sessionId.parse(id);
		const session = z
			.object({
				id: z.literal(id),
				livemode: z.literal(false),
				mode: z.literal("payment"),
				status: z.enum(["open", "complete", "expired"]),
				payment_status: z.string(),
				payment_intent: z
					.string()
					.regex(/^pi_[a-zA-Z0-9_]+$/)
					.nullish(),
				client_reference_id: z.string().uuid(),
				metadata: z.object({ ibc_attempt: z.string().uuid() }),
				currency: z.literal("usd"),
				amount_total: z.number().int(),
				payment_method_types: z.tuple([z.literal("card")])
			})
			.parse(await get(id));
		const attempt = session.client_reference_id;
		const order = await db.find(attempt);
		if (
			!order ||
			attempt !== session.metadata.ibc_attempt ||
			(order.session_id && order.session_id !== id)
		)
			throw new Error("Unknown checkout");
		if (session.status === "open") return false;
		const paid = session.status === "complete" && session.payment_status === "paid";
		const expired = session.status === "expired" && session.payment_status === "unpaid";
		if (!paid && !expired) throw new Error("Pending payment; keep reservation");
		const lines = z
			.object({
				has_more: z.literal(false),
				data: z.array(
					z.object({
						price: z.object({ id: z.string() }),
						quantity: z.number().int().positive()
					})
				)
			})
			.parse(await get(id + "/line_items?limit=100"));
		const actual = lines.data.map((l) => l.price.id + ":" + l.quantity).sort();
		const expected = order.items.map((l) => l.price + ":" + l.quantity).sort();
		if (
			JSON.stringify(actual) !== JSON.stringify(expected) ||
			session.amount_total !== order.items.reduce((n, l) => n + l.cents * l.quantity, 0)
		)
			throw new Error("Checkout contents changed");
		const changed = await db.settle(
			attempt,
			id,
			paid ? "paid" : "expired",
			paid ? (session.payment_intent ?? null) : null
		);
		if (changed) invalidate();
		return changed;
	}
	async function recover(attempt: string, expire = false) {
		const order = await db.find(attempt);
		if (!order || order.state !== "held") throw new ShopError("Reservation already closed.");
		let id = order.session_id;
		if (!id) {
			// An ambiguous POST may have succeeded before the local bind. Never infer expiry from absence.
			const since = Math.floor(order.created_at.getTime() / 1000) - 300;
			const list = await get(
				"?limit=100&created[gte]=" +
					since +
					"&created[lte]=" +
					Math.min(since + 4200, Math.floor(Date.now() / 1000))
			);
			const matches = list.data.filter(
				(s: {
					client_reference_id: string;
					metadata?: { ibc_attempt?: string };
					livemode: boolean;
				}) =>
					!s.livemode && s.client_reference_id === attempt && s.metadata?.ibc_attempt === attempt
			);
			if (list.has_more || matches.length !== 1)
				throw new ShopError("No unique Stripe Session found. Stock remains held for review.");
			id = sessionId.parse(matches[0].id);
			await db.bind(attempt, id);
		}
		sessionId.parse(id);
		if (expire) {
			const current = await get(id);
			if (
				current.id !== id ||
				current.livemode !== false ||
				current.client_reference_id !== attempt ||
				current.metadata?.ibc_attempt !== attempt
			)
				throw new Error("Session mismatch");
			if (current.status === "open") {
				// Payment may win the race. Always retrieve again before settling.
				await send("https://api.stripe.com/v1/checkout/sessions/" + id + "/expire", {
					method: "POST",
					headers: {
						Authorization: "Bearer " + secret,
						"Stripe-Version": "2026-12-16.endive",
						"Idempotency-Key": "ibc-expire-" + attempt
					},
					redirect: "error",
					signal: AbortSignal.timeout(8000)
				});
			}
		}
		await reconcile(id);
		return (await db.find(attempt)).state;
	}
	return { start, reconcile, recover };
}

export function verifiedEvent(raw: string, header: string, signingSecret: string) {
	const fields = header.split(",");
	const timestamp = fields.find((s) => s.startsWith("t="))?.slice(2) ?? "";
	if (
		!/^whsec_.+/.test(signingSecret) ||
		!/^\d+$/.test(timestamp) ||
		Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
	)
		throw new Error("Invalid signature timestamp");
	const digest = createHmac("sha256", signingSecret)
		.update(timestamp + "." + raw)
		.digest();
	if (
		!fields.some(
			(f) => /^v1=[a-f0-9]{64}$/.test(f) && timingSafeEqual(digest, Buffer.from(f.slice(3), "hex"))
		)
	)
		throw new Error("Invalid signature");
	const event = JSON.parse(raw);
	if (event.livemode !== false) throw new Error("Expected test event");
	if (
		["refund.created", "refund.updated", "refund.failed"].includes(event.type) &&
		event.data.object.metadata?.ibc_attempt
	)
		return {
			kind: "refund" as const,
			id: z
				.string()
				.regex(/^re_[a-zA-Z0-9_]+$/)
				.parse(event.data.object.id)
		};
	if (
		!["checkout.session.completed", "checkout.session.expired"].includes(event.type) ||
		!event.data.object.metadata?.ibc_attempt
	)
		return null;
	return { kind: "session" as const, id: sessionId.parse(event.data.object.id) };
}
