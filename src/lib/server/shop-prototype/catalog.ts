import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readThroughJson, deleteCachedJson } from "$lib/server/redis";

export const variantSchema = z.object({
	id: z.string().min(1).max(80),
	label: z.string().trim().min(1).max(60),
	stock: z.number().int().min(0).max(9999)
});
export const productSchema = z.object({
	name: z.string().trim().min(1).max(100),
	description: z.string().trim().min(1).max(500),
	priceCents: z.number().int().min(50).max(100000),
	category: z.enum(["Apparel", "Accessories"]),
	image: z
		.string()
		.trim()
		.max(500)
		.refine((value) => {
			if (!value) return true;
			try {
				return new URL(value).protocol === "https:";
			} catch {
				return false;
			}
		}, "Use a public HTTPS image URL"),
	variants: z
		.array(variantSchema)
		.min(1)
		.max(20)
		.refine(
			(items) =>
				new Set(items.map((item) => item.id)).size === items.length &&
				new Set(items.map((item) => item.label.toLowerCase())).size === items.length,
			"Duplicate variants"
		)
});
export type Product = z.infer<typeof productSchema> & { id: string };
export type CartLine = { productId: string; variantId: string; quantity: number };
export type CheckoutLine = {
	product: Product;
	variant: Product["variants"][number];
	quantity: number;
	stripePriceId?: string;
};

const seed: Product[] = [
	{
		id: "tee",
		name: "Club Tee",
		description: "A classic club shirt for every meet-up.",
		priceCents: 2800,
		category: "Apparel",
		image: "",
		variants: [
			{ id: "s", label: "Small", stock: 4 },
			{ id: "m", label: "Medium", stock: 8 },
			{ id: "l", label: "Large", stock: 6 },
			{ id: "xl", label: "XL", stock: 3 }
		]
	},
	{
		id: "cap",
		name: "Club Cap",
		description: "Everyday cap for the island and beyond.",
		priceCents: 2400,
		category: "Accessories",
		image: "",
		variants: [{ id: "one", label: "One size", stock: 12 }]
	},
	{
		id: "hoodie",
		name: "Club Hoodie",
		description: "A cozy layer for cool evenings by the bay.",
		priceCents: 5200,
		category: "Apparel",
		image: "",
		variants: [
			{ id: "m", label: "Medium", stock: 2 },
			{ id: "l", label: "Large", stock: 5 },
			{ id: "xl", label: "XL", stock: 0 }
		]
	}
];
const cartSchema = z
	.array(
		z.object({
			productId: z.string().min(1).max(80),
			variantId: z.string().min(1).max(80),
			quantity: z.number().int().min(1).max(10)
		})
	)
	.min(1)
	.max(20);

export class ShopError extends Error {}

export function validateCartAgainstProducts(
	products: readonly Product[],
	input: unknown
): CheckoutLine[] {
	const cart = cartSchema.parse(input);
	const counts = new Map<string, CartLine>();
	for (const item of cart) {
		const key = JSON.stringify([item.productId, item.variantId]);
		const count = (counts.get(key)?.quantity ?? 0) + item.quantity;
		if (count > 10) throw new ShopError("Maximum 10 of each item.");
		counts.set(key, { ...item, quantity: count });
	}
	// Never use Redis or browser-submitted prices/availability to authorize checkout.
	return [...counts.values()].map(({ productId, variantId, quantity }) => {
		const product = products.find((p) => p.id === productId);
		const variant = product?.variants.find((v) => v.id === variantId);
		if (!product || !variant || variant.stock < quantity)
			throw new ShopError("An item is no longer available in that quantity.");
		return { product: structuredClone(product), variant: structuredClone(variant), quantity };
	});
}

export function createPrototypeCatalog() {
	// Process-local demo storage (never connected to Neon). Cache keys are isolated per boot
	// and revision; a delayed write to an old revision cannot repopulate the active catalog.
	const products = structuredClone(seed);
	let revision = 0;
	const instance = randomUUID();
	const keyFor = (rev: number) => ({ scope: "demo", version: 1, instance, revision: rev });
	let pending: { revision: number; promise: Promise<Product[]> } | undefined;
	const snapshot = () => structuredClone(products);

	async function list(): Promise<Product[]> {
		const version = revision;
		if (pending?.revision === version) return pending.promise;
		const promise = readThroughJson({
			namespace: "shop-prototype-catalog",
			keyParts: keyFor(version),
			ttlSeconds: 120,
			label: "merchandise catalog demo",
			loader: async () => snapshot()
		});
		pending = { revision: version, promise };
		try {
			return await promise;
		} finally {
			if (pending?.revision === version) pending = undefined;
		}
	}
	async function save(input: unknown, id?: string) {
		const product = productSchema.parse(input);
		const existing = id ? products.findIndex((p) => p.id === id) : -1;
		if (id && existing === -1) throw new ShopError("Product not found.");
		const previous = revision;
		const next = { ...product, id: id ?? randomUUID() };
		if (existing < 0) products.push(next);
		else products[existing] = next;
		revision++;
		await deleteCachedJson("shop-prototype-catalog", keyFor(previous));
		return next;
	}
	const validateCart = (input: unknown) => validateCartAgainstProducts(products, input);
	return { list, save, validateCart, snapshot };
}
export const shopCatalog = createPrototypeCatalog();
