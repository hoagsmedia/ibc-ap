import { paymentOperations } from "$lib/server/shop-prototype/refunds";
import { createHash, randomUUID } from "node:crypto";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { shopCatalog, ShopError } from "$lib/server/shop-prototype/catalog";
import { getStripeCatalog, skuId } from "$lib/server/shop-prototype/stripe-catalog";
import { shopPrototypeAvailable } from "$lib/server/shop-prototype/availability";
import { checkoutService } from "$lib/server/shop-prototype/checkout";
import { sandboxLedger } from "$lib/server/shop-prototype/ledger";
import { mayManage, sample, step } from "$lib/server/shop-prototype/staff";
import { z, ZodError } from "zod";

function requirePrototype(url: URL) {
	if (!shopPrototypeAvailable(url)) error(404);
}
function backend() {
	const secret = process.env.IBC_STRIPE_TEST_SECRET;
	return secret ? getStripeCatalog(secret) : shopCatalog;
}

function safeError(cause: unknown) {
	if (cause instanceof ShopError) return cause.message;
	if (cause instanceof ZodError) return cause.issues[0]?.message ?? "Invalid product or cart.";
	return "Something went wrong. Please try again.";
}
export const load: PageServerLoad = async ({ url, setHeaders, locals }) => {
	requirePrototype(url);
	setHeaders({ "Cache-Control": "private, no-store" });
	const key = process.env.IBC_STRIPE_TEST_SECRET;
	if (key && process.env.IBC_STRIPE_TEST_WEBHOOK_SECRET)
		await paymentOperations(sandboxLedger(), key, getStripeCatalog(key).invalidate).sweep();
	const products = await backend().list();
	const manager = mayManage(locals);
	const db = manager && process.env.IBC_STRIPE_TEST_SECRET ? sandboxLedger() : null;
	const held = db ? await db.held() : {};
	return {
		products,
		manager,
		orders: manager ? (db ? await db.orders() : sample.orders()) : [],
		reserved: manager
			? Object.fromEntries(
					products.flatMap((p) =>
						p.variants.map((v) => [p.id + "/" + v.id, held[skuId(p.id, v.id)] ?? 0])
					)
				)
			: {},
		stripeConfigured: !!process.env.IBC_STRIPE_TEST_SECRET,
		checkout: url.searchParams.get("checkout")
	};
};

export const actions: Actions = {
	payment: async ({ url, request, locals }) => {
		requirePrototype(url);
		const key = process.env.IBC_STRIPE_TEST_SECRET;
		if (!key || !mayManage(locals) || !locals.user) error(403);
		if (!process.env.IBC_STRIPE_TEST_WEBHOOK_SECRET?.startsWith("whsec_"))
			return fail(409, { message: "Start local webhook forwarding first." });
		const fields = await request.formData();
		const id = String(fields.get("order") ?? "");
		const action = fields.get("operation");
		const ops = paymentOperations(sandboxLedger(), key, getStripeCatalog(key).invalidate);
		try {
			if (action === "refund" && fields.get("confirm") === "refund") {
				const stage = z.enum(["new", "packed", "fulfilled"]).parse(fields.get("from"));
				const status = await ops.refund(id, locals.user.id, stage);
				return {
					advanced:
						status === "succeeded"
							? "Full refund verified."
							: status === "failed"
								? "Refund failed. Review in Stripe."
								: "Refund pending. Refresh to check Stripe."
				};
			}
			if (action === "check" || (action === "expire" && fields.get("confirm") === "expire")) {
				const state = await ops.recover(id, action === "expire");
				return {
					advanced:
						state === "held"
							? "Checkout is still open. Stock remains reserved."
							: state === "paid"
								? "Payment verified."
								: "Checkout expired. Stock released."
				};
			}
			return fail(400, { message: "Confirm this operation first." });
		} catch (cause) {
			return fail(409, { message: safeError(cause) });
		}
	},
	advance: async ({ url, request, locals }) => {
		requirePrototype(url);
		if (!mayManage(locals)) error(403);
		const fields = await request.formData();
		try {
			const id = String(fields.get("order") ?? "");
			const from = step.parse(fields.get("from"));
			if (process.env.IBC_STRIPE_TEST_SECRET)
				await sandboxLedger().advance(id, from, locals.user!.id);
			else sample.advance(id, from);
			return { advanced: from === "new" ? "Order packed." : "Order fulfilled." };
		} catch (cause) {
			return fail(409, { message: safeError(cause) });
		}
	},
	save: async ({ url, request, locals }) => {
		requirePrototype(url);
		if (!mayManage(locals)) error(403);
		const fields = await request.formData();
		try {
			const rawPrice = String(fields.get("price") ?? "");
			if (!/^\d+(\.\d{1,2})?$/.test(rawPrice))
				throw new ShopError("Enter a valid price in dollars.");
			const raw = fields.getAll("option");
			const counts = fields.getAll("quantity");
			if (raw.length !== counts.length) throw new ShopError("Provide a quantity for every option.");
			const id = String(fields.get("id") ?? "") || undefined;
			const store = backend();
			const attempt = String(fields.get("saveAttempt") ?? "");
			if (!/^[0-9a-f-]{36}$/i.test(attempt)) throw new ShopError("Invalid product edit attempt.");
			const prior = id
				? "existingVariants" in store
					? await store.existingVariants(id)
					: (shopCatalog.snapshot().find((p) => p.id === id)?.variants ?? [])
				: [];
			const variants = raw.map((line, i) => {
				const label = String(line).trim(),
					stock = String(counts[i]);
				if (!label || !/^\d+$/.test(stock))
					throw new ShopError("Enter a size or color and a whole number for stock.");
				return {
					id:
						prior.find((v) => v.label === label.trim())?.id ??
						(process.env.IBC_STRIPE_TEST_SECRET
							? createHash("sha256")
									.update(attempt + "\0" + label.trim())
									.digest("hex")
									.slice(0, 32)
							: randomUUID()),
					label: label.trim(),
					stock: Number(stock)
				};
			});
			await store.save(
				{
					name: fields.get("name"),
					description: fields.get("description"),
					priceCents: Math.round(Number(rawPrice) * 100),
					category: fields.get("category"),
					image: fields.get("image") ?? "",
					variants
				},
				id,
				attempt
			);
			return { saved: true };
		} catch (cause) {
			return fail(400, { message: safeError(cause) });
		}
	},
	checkout: async ({ url, request }) => {
		requirePrototype(url);
		const fields = await request.formData();
		let target: string | undefined;
		try {
			const cart = String(fields.get("cart") ?? "");
			const secret = process.env.IBC_STRIPE_TEST_SECRET;
			if (secret) {
				if (!process.env.IBC_STRIPE_TEST_WEBHOOK_SECRET?.startsWith("whsec_"))
					throw new ShopError("Set up local webhook forwarding before test checkout.");
				const catalog = getStripeCatalog(secret);
				target = await checkoutService(sandboxLedger(), secret, catalog.invalidate).start(
					String(fields.get("attempt") ?? ""),
					url.origin,
					cart,
					() => catalog.validateCart(JSON.parse(cart))
				);
			} else {
				const lines = shopCatalog.validateCart(JSON.parse(cart));
				sample.record(String(fields.get("attempt") ?? ""), lines);
				return {
					demoCheckout: true,
					totalCents: lines.reduce((n, line) => n + line.product.priceCents * line.quantity, 0)
				};
			}
		} catch (cause) {
			return fail(400, { message: safeError(cause) });
		}
		redirect(303, target!);
	}
};
