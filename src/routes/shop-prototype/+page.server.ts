import { randomUUID } from "node:crypto";
import { dev } from "$app/environment";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { shopCatalog, ShopError } from "$lib/server/shop-prototype/catalog";
import { createTestCheckout } from "$lib/server/shop-prototype/stripe";
import { ZodError } from "zod";

function requirePrototype(url: URL) {
	// Deliberately unavailable in production and on a deployed preview.
	if (
		!dev ||
		process.env.IBC_SHOP_PROTOTYPE !== "1" ||
		!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
	)
		error(404);
}
function safeError(cause: unknown) {
	if (cause instanceof ShopError) return cause.message;
	if (cause instanceof ZodError) return cause.issues[0]?.message ?? "Invalid product or cart.";
	return "Something went wrong. Please try again.";
}
export const load: PageServerLoad = async ({ url, setHeaders }) => {
	requirePrototype(url);
	setHeaders({ "Cache-Control": "private, no-store" });
	return {
		products: await shopCatalog.list(),
		stripeConfigured: !!process.env.IBC_STRIPE_TEST_SECRET,
		checkout: url.searchParams.get("checkout")
	};
};

export const actions: Actions = {
	save: async ({ url, request }) => {
		requirePrototype(url);
		const fields = await request.formData();
		try {
			const rawPrice = String(fields.get("price") ?? "");
			if (!/^\d+(\.\d{1,2})?$/.test(rawPrice))
				throw new ShopError("Enter a valid price in dollars.");
			const raw = String(fields.get("variants") ?? "")
				.split("\n")
				.filter((s) => s.trim());
			const id = String(fields.get("id") ?? "") || undefined;
			const prior = shopCatalog.snapshot().find((p) => p.id === id);
			const variants = raw.map((line) => {
				const [label, stock, ...rest] = line.split("|");
				if (rest.length || !label?.trim() || !/^\d+$/.test(stock?.trim() ?? ""))
					throw new ShopError("Enter each option like Medium | 8.");
				return {
					id: prior?.variants.find((v) => v.label === label.trim())?.id ?? randomUUID(),
					label: label.trim(),
					stock: Number(stock)
				};
			});
			await shopCatalog.save(
				{
					name: fields.get("name"),
					description: fields.get("description"),
					priceCents: Math.round(Number(rawPrice) * 100),
					category: fields.get("category"),
					image: fields.get("image") ?? "",
					variants
				},
				id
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
			const lines = shopCatalog.validateCart(JSON.parse(String(fields.get("cart") ?? "")));
			const secret = process.env.IBC_STRIPE_TEST_SECRET;
			if (secret)
				target = await createTestCheckout(
					lines,
					url.origin,
					secret,
					String(fields.get("attempt") ?? "")
				);
			else
				return {
					demoCheckout: true,
					totalCents: lines.reduce((n, line) => n + line.product.priceCents * line.quantity, 0)
				};
		} catch (cause) {
			return fail(400, { message: safeError(cause) });
		}
		redirect(303, target!);
	}
};
