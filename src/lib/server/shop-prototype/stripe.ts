import type { CheckoutLine } from "./catalog";

export function isTestSecret(secret: string) {
	return /^(sk|rk)_test_[A-Za-z0-9_]+$/.test(secret);
}
export function makeCheckoutParams(lines: CheckoutLine[], origin: string) {
	const params = new URLSearchParams({
		mode: "payment",
		success_url: origin + "/shop-prototype?checkout=returned",
		cancel_url: origin + "/shop-prototype?checkout=cancelled"
	});
	for (const [i, line] of lines.entries()) {
		const target = `line_items[${i}]`;
		params.set(target + "[quantity]", String(line.quantity));
		if (line.stripePriceId) {
			if (!/^price_[A-Za-z0-9_]+$/.test(line.stripePriceId))
				throw new Error("Invalid Stripe price reference.");
			params.set(target + "[price]", line.stripePriceId);
			continue;
		}
		params.set(target + "[price_data][currency]", "usd");
		params.set(target + "[price_data][unit_amount]", String(line.product.priceCents));
		params.set(
			target + "[price_data][product_data][name]",
			line.product.name + " — " + line.variant.label
		);
		params.set(target + "[price_data][product_data][description]", line.product.description);
		if (line.product.image)
			params.set(target + "[price_data][product_data][images][0]", line.product.image);
	}
	return params;
}

/** Test-only Checkout. No accounts, credentials, real payments, or fulfillment are configured here. */
export async function createTestCheckout(
	lines: CheckoutLine[],
	origin: string,
	secret: string,
	idempotencyKey: string,
	send = fetch
) {
	if (!isTestSecret(secret)) throw new Error("A Stripe test-mode key is required.");
	if (!/^[0-9a-f-]{36}$/i.test(idempotencyKey)) throw new Error("Invalid checkout attempt.");
	if (!lines.length || lines.some((line) => !line.stripePriceId))
		throw new Error("A persistent Stripe Price is required for sandbox Checkout.");
	return (await postSession(makeCheckoutParams(lines, origin), secret, idempotencyKey, send)).url;
}
export class RejectedSession extends Error {}
export async function postSession(
	body: URLSearchParams,
	secret: string,
	idempotencyKey: string,
	send: typeof fetch
) {
	if (!isTestSecret(secret)) throw new Error("Sandbox key required.");
	const response = await send("https://api.stripe.com/v1/checkout/sessions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${secret}`,
			"Content-Type": "application/x-www-form-urlencoded",
			"Stripe-Version": "2026-12-16.endive",
			"Idempotency-Key": idempotencyKey
		},
		body,
		signal: AbortSignal.timeout(8000)
	});
	if (response.status === 400 && (await response.json()).error?.type === "invalid_request_error")
		throw new RejectedSession("Stripe rejected the Checkout parameters.");
	if (!response.ok) throw new Error("Stripe test checkout could not be created.");
	const session = (await response.json()) as { id?: string; url?: string; livemode?: boolean };
	if (
		session.livemode !== false ||
		!session.id?.startsWith("cs_test_") ||
		typeof session.url !== "string"
	)
		throw new Error("Stripe returned an unexpected checkout session.");
	const url = new URL(session.url);
	if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com")
		throw new Error("Unexpected checkout destination.");
	return { id: session.id, url: url.toString() };
}
