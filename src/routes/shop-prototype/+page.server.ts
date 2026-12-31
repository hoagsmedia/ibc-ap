import { createHash, randomUUID } from "node:crypto";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { shopCatalog, ShopError } from "$lib/server/shop-prototype/catalog";
import { getStripeCatalog } from "$lib/server/shop-prototype/stripe-catalog";
import { shopPrototypeAvailable } from "$lib/server/shop-prototype/availability";
import { createTestCheckout } from "$lib/server/shop-prototype/stripe";
import { ZodError } from "zod";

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
export const load: PageServerLoad = async ({ url, setHeaders }) => {
	requirePrototype(url);
	setHeaders({ "Cache-Control": "private, no-store" });
	return {
		products: await backend().list(),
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
			const store = backend();
			const attempt = String(fields.get("saveAttempt") ?? "");
			if (!/^[0-9a-f-]{36}$/i.test(attempt)) throw new ShopError("Invalid product edit attempt.");
			const prior = id
				? "existingVariants" in store
					? await store.existingVariants(id)
					: (shopCatalog.snapshot().find((p) => p.id === id)?.variants ?? [])
				: [];
			const variants = raw.map((line) => {
				const [label, stock, ...rest] = line.split("|");
				if (rest.length || !label?.trim() || !/^\d+$/.test(stock?.trim() ?? ""))
					throw new ShopError("Enter each option like Medium | 8.");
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
			const lines = await backend().validateCart(JSON.parse(String(fields.get("cart") ?? "")));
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
