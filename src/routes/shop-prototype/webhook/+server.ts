import type { RequestHandler } from "./$types";
import { shopPrototypeAvailable } from "$lib/server/shop-prototype/availability";
import { sandboxLedger } from "$lib/server/shop-prototype/ledger";
import { checkoutService, verifiedSession } from "$lib/server/shop-prototype/checkout";
import { getStripeCatalog } from "$lib/server/shop-prototype/stripe-catalog";

export const POST: RequestHandler = async ({ url, request }) => {
	const key = process.env.IBC_STRIPE_TEST_SECRET;
	const signing = process.env.IBC_STRIPE_TEST_WEBHOOK_SECRET;
	if (!shopPrototypeAvailable(url) || !key || !signing) return new Response(null, { status: 404 });
	let id;
	try {
		id = verifiedSession(
			await request.text(),
			request.headers.get("stripe-signature") ?? "",
			signing
		);
	} catch {
		return new Response(null, { status: 400 });
	}
	if (id) {
		try {
			await checkoutService(sandboxLedger(), key, getStripeCatalog(key).invalidate).reconcile(id);
		} catch {
			return new Response(null, { status: 503 });
		}
	}
	return new Response(null, { status: 204 });
};
