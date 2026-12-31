import { sandboxLedger, type Ledger } from "./ledger";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { deleteCachedJson, readThroughJson } from "$lib/server/redis";
import {
	productSchema,
	ShopError,
	validateCartAgainstProducts,
	type Product,
	type CheckoutLine
} from "./catalog";
import { isTestSecret } from "./stripe";

const marker = "ibc-merch-sandbox-v1";
const safeId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const key = (value: string) => createHash("sha256").update(value).digest("hex");
export const skuId = (group: string, variant: string) =>
	"ibc_merch_" + key(JSON.stringify([group, variant])).slice(0, 40);
const priceSchema = z.object({
	id: z.string().regex(/^price_[A-Za-z0-9_]+$/),
	livemode: z.literal(false),
	active: z.boolean(),
	currency: z.literal("usd"),
	type: z.literal("one_time"),
	unit_amount: z.number().int().min(50).max(100000),
	product: z.string()
});
const stripeProduct = z.object({
	id: z.string(),
	livemode: z.literal(false),
	active: z.boolean(),
	name: z.string(),
	description: z.string().nullable(),
	images: z.array(z.string()).max(8),
	default_price: priceSchema,
	metadata: z.record(z.string())
});
type StripeProduct = z.infer<typeof stripeProduct>;
type Group = { product: Product; prices: Record<string, string> };
const listSchema = z.object({ data: z.array(z.unknown()), has_more: z.boolean() });

function checkOwned(raw: unknown) {
	const p = stripeProduct.parse(raw);
	const m = p.metadata;
	if (
		m.ibc_catalog !== marker ||
		!safeId.safeParse(m.ibc_group).success ||
		!safeId.safeParse(m.ibc_variant).success ||
		p.id !== skuId(m.ibc_group, m.ibc_variant) ||
		!p.active ||
		!p.default_price.active ||
		p.default_price.product !== p.id
	)
		throw new ShopError("Unexpected Stripe sandbox product.");
	return p;
}

function matchesProduct(
	p: StripeProduct,
	parsed: z.infer<typeof productSchema>,
	v: Product["variants"][number]
) {
	return (
		p.default_price.unit_amount === parsed.priceCents &&
		p.metadata.ibc_name === parsed.name &&
		p.name === parsed.name + " — " + v.label &&
		p.description === parsed.description &&
		p.metadata.ibc_option === v.label &&
		p.metadata.ibc_category === parsed.category &&
		(p.images[0] ?? "") === parsed.image
	);
}

function groupProducts(rows: StripeProduct[], stock: Map<string, number>): Group[] {
	const groups = new Map<string, Group>();
	for (const row of rows) {
		const m = row.metadata;
		const base = {
			id: m.ibc_group,
			name: m.ibc_name,
			description: row.description ?? "",
			category: m.ibc_category,
			image: row.images[0] ?? "",
			priceCents: row.default_price.unit_amount
		};
		const variant = { id: m.ibc_variant, label: m.ibc_option, stock: stock.get(row.id) ?? 0 };
		const current = groups.get(base.id);
		if (current) {
			const p = current.product;
			if (
				p.name !== base.name ||
				p.description !== base.description ||
				p.category !== base.category ||
				p.image !== base.image ||
				p.priceCents !== base.priceCents
			)
				throw new ShopError(
					"A Stripe product group has conflicting details. Retry the product edit before checkout."
				);
			p.variants.push(variant);
			current.prices[variant.id] = row.default_price.id;
		} else {
			const p = productSchema.parse({ ...base, variants: [variant] });
			groups.set(base.id, {
				product: { ...p, id: base.id },
				prices: { [variant.id]: row.default_price.id }
			});
		}
	}
	for (const g of groups.values()) {
		g.product.variants.sort((a, b) => a.label.localeCompare(b.label));
		productSchema.parse(g.product);
	}
	return [...groups.values()].sort((a, b) => a.product.name.localeCompare(b.product.name));
}

/** Calls only Stripe's test API. Authorization remains server-side; no error response or keys are logged. */
function createTransport(secret: string, send: typeof fetch) {
	if (!isTestSecret(secret))
		throw new ShopError("Set an IBC-specific Stripe sandbox key, not a live key.");
	async function request(path: string, params?: URLSearchParams, operation?: string) {
		const response = await send("https://api.stripe.com/v1/" + path, {
			method: operation ? "POST" : "GET",
			headers: {
				Authorization: "Bearer " + secret,
				"Stripe-Version": "2026-12-16.endive",
				...(operation
					? { "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": operation }
					: {})
			},
			body: operation ? params : undefined,
			signal: AbortSignal.timeout(8000),
			redirect: "error"
		});
		if (!response.ok) {
			if (response.status === 404 && !operation) return null;
			throw new ShopError(
				"Stripe sandbox request failed (" +
					response.status +
					"). Check the sandbox key and permissions."
			);
		}
		return response.json() as Promise<unknown>;
	}
	return {
		get: async (path: string, params = new URLSearchParams()) =>
			request(path + (params.size ? "?" + params : "")),
		post: async (path: string, params: URLSearchParams, operation: string) =>
			request(path, params, operation)
	};
}

export function createStripeCatalog(secret: string, send = fetch, ledger?: Ledger) {
	const api = createTransport(secret, send);
	// Unit tests can omit the DB. The route always supplies a local ledger.
	const memory = new Map<string, number>();
	const stock = async () => (ledger ? ledger.stock() : memory);
	function invalidate() {
		revision++;
		pending = undefined;
	}
	const instance = randomUUID();
	let revision = 0;
	const cacheKey = (rev: number) => ({
		scope: "stripe-sandbox",
		version: 2,
		instance,
		revision: rev
	});
	let pending: { version: number; promise: Promise<Group[]> } | undefined;

	async function fetchOwned(): Promise<StripeProduct[]> {
		const result = new Map<string, StripeProduct>();
		let cursor: string | undefined;
		for (let page = 0; page < 10; page++) {
			const q = new URLSearchParams({
				active: "true",
				limit: "100",
				"expand[]": "data.default_price"
			});
			if (cursor) q.set("starting_after", cursor);
			const list = listSchema.parse(await api.get("products", q));
			for (const raw of list.data) {
				const peek = z
					.object({ id: z.string(), metadata: z.record(z.string()).optional() })
					.passthrough()
					.parse(raw);
				if (peek.metadata?.ibc_catalog === marker) {
					const p = checkOwned(raw);
					result.set(p.id, p);
				}
			}
			if (!list.has_more) return [...result.values()];
			const next = z.object({ id: z.string() }).parse(list.data.at(-1)).id;
			if (next === cursor) throw new ShopError("Stripe catalog pagination did not advance.");
			cursor = next;
		}
		throw new ShopError("Sandbox catalog exceeds the prototype limit.");
	}
	async function readGroups() {
		const version = revision;
		if (pending?.version === version) return pending.promise;
		const promise = readThroughJson({
			namespace: "shop-prototype-catalog",
			keyParts: cacheKey(version),
			ttlSeconds: 120,
			label: "IBC Stripe sandbox catalog",
			loader: async () => groupProducts(await fetchOwned(), await stock())
		});
		pending = { version, promise };
		try {
			return await promise;
		} finally {
			if (pending?.version === version) pending = undefined;
		}
	}
	async function list() {
		return (await readGroups()).map((g) => structuredClone(g.product));
	}
	// Serializes sandbox writes in this single development server only. Production needs
	// durable per-SKU reservations, a write queue and webhook-triggered invalidation.
	let write = Promise.resolve();
	async function save(input: unknown, id: string | undefined, attempt: string) {
		const parsed = productSchema.parse(input);
		const op = safeId.parse(attempt);
		const group = safeId.parse(id ?? op);
		const previousWrite = write;
		let done!: () => void;
		write = new Promise<void>((resolve) => {
			done = resolve;
		});
		await previousWrite;
		try {
			const existing = (await fetchOwned()).filter((p) => p.metadata.ibc_group === group);
			if (id && !existing.length) throw new ShopError("Stripe product group not found.");
			if (existing.some((p) => !parsed.variants.some((v) => v.id === p.metadata.ibc_variant)))
				throw new ShopError(
					"Remove or archive variants separately; this sandbox edit cannot silently retire a SKU."
				);
			for (const v of parsed.variants) {
				safeId.parse(v.id);
				const stripeId = skuId(group, v.id);
				const priorRaw = await api.get(
					"products/" + stripeId,
					new URLSearchParams({ "expand[]": "default_price" })
				);
				const prior = priorRaw ? checkOwned(priorRaw) : null;
				if (prior && matchesProduct(prior, parsed, v)) continue;
				const params = new URLSearchParams({
					name: parsed.name + " — " + v.label,
					description: parsed.description,
					active: "true",
					shippable: "true",
					"metadata[ibc_catalog]": marker,
					"metadata[ibc_group]": group,
					"metadata[ibc_variant]": v.id,
					"metadata[ibc_name]": parsed.name,
					"metadata[ibc_category]": parsed.category,
					"metadata[ibc_option]": v.label
				});
				if (parsed.image) params.set("images[0]", parsed.image);
				else if (prior?.images.length) params.set("images", "");
				const opKey = (step: string, body: URLSearchParams) =>
					key(JSON.stringify([marker, op, stripeId, step, body.toString()]));
				if (!prior) {
					params.set("id", stripeId);
					params.set("default_price_data[currency]", "usd");
					params.set("default_price_data[unit_amount]", String(parsed.priceCents));
					await api.post("products", params, opKey("create", params));
				} else {
					if (prior.default_price.unit_amount !== parsed.priceCents) {
						const priceParams = new URLSearchParams({
							product: stripeId,
							currency: "usd",
							unit_amount: String(parsed.priceCents)
						});
						const next = priceSchema.parse(
							await api.post("prices", priceParams, opKey("price", priceParams))
						);
						if (next.product !== stripeId || !next.active || next.unit_amount !== parsed.priceCents)
							throw new ShopError("Stripe returned a conflicting price.");
						params.set("default_price", next.id);
					}
					await api.post("products/" + stripeId, params, opKey("update", params));
				}
				const verified = checkOwned(
					await api.get(
						"products/" + stripeId,
						new URLSearchParams({ "expand[]": "default_price" })
					)
				);
				if (
					verified.default_price.unit_amount !== parsed.priceCents ||
					verified.metadata.ibc_name !== parsed.name ||
					verified.name !== parsed.name + " — " + v.label ||
					verified.description !== parsed.description ||
					verified.metadata.ibc_option !== v.label ||
					verified.metadata.ibc_category !== parsed.category ||
					(verified.images[0] ?? "") !== parsed.image
				)
					throw new ShopError("Stripe product verification failed; retry the same edit.");
			}
			const entries = new Map(parsed.variants.map((v) => [skuId(group, v.id), v.stock]));
			if (ledger) await ledger.save(entries);
			else for (const [sku, n] of entries) memory.set(sku, n);
			return { ...parsed, id: group };
		} finally {
			const previous = revision;
			revision++;
			try {
				await deleteCachedJson("shop-prototype-catalog", cacheKey(previous));
			} finally {
				done();
			}
		}
	}
	async function validateCart(input: unknown): Promise<CheckoutLine[]> {
		// Always re-read current Stripe product/default-price IDs rather than trusting UI or cache.
		const groups = groupProducts(await fetchOwned(), await stock());
		return validateCartAgainstProducts(
			groups.map((g) => g.product),
			input
		).map((line) => {
			const stripePriceId = groups.find((g) => g.product.id === line.product.id)?.prices[
				line.variant.id
			];
			if (!stripePriceId) throw new ShopError("Missing Stripe price; please refresh.");
			return { ...line, stripePriceId };
		});
	}
	async function existingVariants(group: string) {
		safeId.parse(group);
		return (await fetchOwned())
			.filter((p) => p.metadata.ibc_group === group)
			.map((p) => ({ id: p.metadata.ibc_variant, label: p.metadata.ibc_option }));
	}
	return { list, save, validateCart, existingVariants, invalidate };
}

let current: { secret: string; catalog: ReturnType<typeof createStripeCatalog> } | undefined;
export function getStripeCatalog(secret: string) {
	if (current?.secret !== secret)
		current = { secret, catalog: createStripeCatalog(secret, fetch, sandboxLedger()) };
	return current.catalog;
}
