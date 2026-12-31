<script lang="ts">
	import { enhance } from "$app/forms";
	import ShoppingBag from "@lucide/svelte/icons/shopping-bag";
	import Shirt from "@lucide/svelte/icons/shirt";
	import Package from "@lucide/svelte/icons/package";
	import Plus from "@lucide/svelte/icons/plus";
	import Minus from "@lucide/svelte/icons/minus";
	import ShoppingCart from "@lucide/svelte/icons/shopping-cart";
	import Check from "@lucide/svelte/icons/check";
	import ArrowRight from "@lucide/svelte/icons/arrow-right";
	import Settings2 from "@lucide/svelte/icons/settings-2";
	import Tag from "@lucide/svelte/icons/tag";
	import X from "@lucide/svelte/icons/x";
	import Store from "@lucide/svelte/icons/store";
	import type { PageProps } from "./$types";
	let { data, form }: PageProps = $props();
	type Product = (typeof data.products)[number];
	type Cart = { productId: string; variantId: string; quantity: number };
	let tab = $state<"shop" | "inventory">("shop");
	let selections = $state<Record<string, string>>({});
	let cart = $state<Cart[]>([]);
	let editing = $state<Product | null>(null);
	let adding = $state(false);
	let saveAttempt = $state(crypto.randomUUID());
	let attempt = $state(crypto.randomUUID());
	let cartItems = $derived(
		cart.flatMap((item) => {
			const product = data.products.find((p) => p.id === item.productId);
			const option = product?.variants.find((v) => v.id === item.variantId);
			return product && option ? [{ ...item, product, option }] : [];
		})
	);
	let total = $derived(
		cartItems.reduce((n, line) => n + line.quantity * line.product.priceCents, 0)
	);
	let cartCount = $derived(cart.reduce((n, item) => n + item.quantity, 0));
	const money = (value: number) =>
		new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value / 100);
	function selection(product: Product) {
		return (
			product.variants.find((v) => v.id === selections[product.id]) ??
			product.variants.find((v) => v.stock > 0) ??
			product.variants[0]
		);
	}
	function add(product: Product) {
		const variant = selection(product);
		const item = cart.find((c) => c.productId === product.id && c.variantId === variant.id);
		if ((item?.quantity ?? 0) >= Math.min(10, variant.stock)) return;
		if (item) cart = cart.map((c) => (c === item ? { ...c, quantity: c.quantity + 1 } : c));
		else cart = [...cart, { productId: product.id, variantId: variant.id, quantity: 1 }];
		attempt = crypto.randomUUID();
	}
	function change(item: Cart, delta: number) {
		const line = cartItems.find(
			(c) => c.productId === item.productId && c.variantId === item.variantId
		);
		if (!line || item.quantity + delta > Math.min(10, line.option.stock)) return;
		cart = cart
			.map((c) =>
				c.productId === item.productId && c.variantId === item.variantId
					? { ...c, quantity: c.quantity + delta }
					: c
			)
			.filter((c) => c.quantity > 0);
		attempt = crypto.randomUUID();
	}
	function openEditor(p: Product | null) {
		editing = p;
		adding = true;
		saveAttempt = crypto.randomUUID();
	}
</script>

<svelte:head><title>Club Shop | IBC prototype</title></svelte:head>
<div class="mx-auto max-w-5xl py-8 md:py-12">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-2">
		<div
			class="text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-widest uppercase"
		>
			<Store size={15} /> Island Beer Club / Merchandise
		</div>
		<span
			class="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300"
			>Prototype • no real payments</span
		>
	</div>
	<div class="bg-stout text-stout-foreground relative overflow-hidden rounded-2xl p-7 md:p-10">
		<div class="bg-primary/10 absolute -top-20 -right-10 h-64 w-64 rounded-full blur-3xl"></div>
		<div class="relative flex items-center justify-between gap-6">
			<div class="max-w-xl">
				<p class="text-primary mb-3 text-xs font-bold tracking-[0.22em] uppercase">
					The club collection
				</p>
				<h1 class="text-4xl leading-tight font-bold tracking-tight md:text-5xl">
					Good times.<br />Great company.
				</h1>
				<p class="text-muted-foreground mt-3 text-sm md:text-base">
					Gear up for the next meet-up. A little bit of the island, wherever you go.
				</p>
			</div>
			<img
				src="/logo-ibc.webp"
				alt="Island Beer Club logo"
				class="hidden h-auto w-32 object-contain opacity-90 sm:block"
			/>
		</div>
	</div>
	<div class="my-7 flex items-center gap-2 border-b">
		<button
			onclick={() => (tab = "shop")}
			class="flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold {tab === 'shop'
				? 'border-primary'
				: 'text-muted-foreground border-transparent'}"><ShoppingBag size={16} /> Shop</button
		>
		<button
			onclick={() => (tab = "inventory")}
			class="flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold {tab === 'inventory'
				? 'border-primary'
				: 'text-muted-foreground border-transparent'}"
			><Settings2 size={16} /> Manage inventory</button
		>
	</div>
	{#if form?.message}<p
			role="alert"
			class="border-destructive/30 bg-destructive/10 text-destructive mb-4 rounded-lg border p-3 text-sm"
		>
			{form.message}
		</p>{/if}
	{#if form?.saved}<p
			role="status"
			class="mb-4 flex items-center gap-2 rounded-lg border border-green-600/20 bg-green-500/10 p-3 text-sm"
		>
			<Check size={18} /> Product saved. Catalog cache refreshed.
		</p>{/if}
	{#if form?.demoCheckout}<p
			role="status"
			class="mb-4 flex items-center gap-2 rounded-lg border border-green-600/20 bg-green-500/10 p-3 text-sm"
		>
			<Check size={18} /> Demo checkout validated: {money(form.totalCents)}. No payment taken.
		</p>{/if}
	{#if data.checkout === "returned"}<p class="mb-4 rounded-lg border p-3 text-sm">
			Returned from test checkout. Payment has not been verified; no order was fulfilled.
		</p>{:else if data.checkout === "cancelled"}<p class="mb-4 rounded-lg border p-3 text-sm">
			Test checkout cancelled.
		</p>{/if}
	{#if tab === "shop"}
		<div class="grid gap-7 lg:grid-cols-[1fr_280px]">
			<section>
				<div class="mb-4 flex items-center justify-between">
					<h2 class="text-xl font-semibold tracking-tight">Club favorites</h2>
					<span class="text-muted-foreground text-xs">{data.products.length} products</span>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					{#each data.products as product (product.id)}
						<article
							class="bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm"
						>
							<div
								class="bg-secondary relative flex aspect-[5/3] items-center justify-center overflow-hidden"
							>
								{#if product.image}
									<img src={product.image} alt={product.name} class="h-full w-full object-cover" />
								{:else}
									<div
										class="border-border bg-accent text-accent-foreground grid h-24 w-24 place-items-center rounded-full border"
									>
										{#if product.category === "Apparel"}<Shirt
												size={49}
												strokeWidth={1.2}
											/>{:else}<Package size={47} strokeWidth={1.2} />{/if}
									</div>
									<span
										class="bg-background/85 text-muted-foreground absolute right-2 bottom-2 rounded-full px-2 py-1 text-[10px]"
										>Sample item</span
									>
								{/if}
							</div>
							<div class="space-y-3 p-4">
								<div class="flex items-start justify-between gap-2">
									<div>
										<p
											class="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase"
										>
											{product.category}
										</p>
										<h3 class="text-base leading-snug font-semibold">{product.name}</h3>
									</div>
									<span class="font-semibold whitespace-nowrap">{money(product.priceCents)}</span>
								</div>
								<p class="text-muted-foreground min-h-10 text-sm">{product.description}</p>
								<label class="block text-xs font-medium" for={"size-" + product.id}>Option</label>
								<select
									id={"size-" + product.id}
									value={selection(product).id}
									onchange={(e) =>
										(selections = { ...selections, [product.id]: e.currentTarget.value })}
									class="bg-background w-full rounded-lg border px-3 py-2 text-sm"
								>
									{#each product.variants as option (option.id)}<option
											value={option.id}
											disabled={option.stock === 0}
											>{option.label}{option.stock === 0 ? " (sold out)" : ""}</option
										>{/each}
								</select>
								<div class="flex items-center justify-between gap-2">
									<span
										class="text-xs {selection(product).stock > 0
											? 'text-green-700 dark:text-green-400'
											: 'text-destructive'}"
										>{selection(product).stock === 0
											? "Sold out"
											: selection(product).stock <= 3
												? "Only " + selection(product).stock + " left"
												: "In stock"}</span
									>
									<button
										onclick={() => add(product)}
										disabled={selection(product).stock === 0 ||
											(cart.find(
												(c) => c.productId === product.id && c.variantId === selection(product).id
											)?.quantity ?? 0) >= Math.min(10, selection(product).stock)}
										class="bg-primary text-primary-foreground flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40"
										><Plus size={15} /> Add to bag</button
									>
								</div>
							</div>
						</article>
					{/each}
				</div>
			</section>
			<aside class="bg-card h-fit rounded-xl border p-4 shadow-sm">
				<h2 class="mb-4 flex items-center gap-2 text-lg font-semibold">
					<ShoppingCart size={19} /> Your bag
					<span class="bg-muted ml-auto rounded-full px-2 py-0.5 text-xs">{cartCount}</span>
				</h2>
				{#if cartItems.length === 0}<div
						class="bg-muted/60 text-muted-foreground rounded-lg p-5 text-center text-sm"
					>
						Your bag is empty.
					</div>{:else}
					{#each cartItems as item (item.productId + ":" + item.variantId)}
						<div class="mb-3 border-b pb-3">
							<div class="flex justify-between gap-2 text-sm">
								<strong>{item.product.name}</strong><span
									>{money(item.quantity * item.product.priceCents)}</span
								>
							</div>
							<p class="text-muted-foreground mb-2 text-xs">{item.option.label}</p>
							<div class="flex items-center gap-2">
								<button
									aria-label={"Remove one " + item.product.name}
									onclick={() => change(item, -1)}
									class="rounded border p-1.5"><Minus size={14} /></button
								><span class="text-sm">{item.quantity}</span><button
									aria-label={"Add one " + item.product.name}
									onclick={() => change(item, 1)}
									disabled={item.quantity >= Math.min(10, item.option.stock)}
									class="rounded border p-1.5 disabled:opacity-40"><Plus size={14} /></button
								>
							</div>
						</div>
					{/each}
				{/if}
				<div class="my-4 flex justify-between text-base font-semibold">
					<span>Subtotal</span><span>{money(total)}</span>
				</div>
				<form method="POST" action="?/checkout" use:enhance>
					<input type="hidden" name="cart" value={JSON.stringify(cart)} />
					<input type="hidden" name="attempt" value={attempt} />
					<button
						disabled={cart.length === 0 || cartItems.length !== cart.length}
						class="bg-primary text-primary-foreground flex w-full items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold disabled:opacity-40"
						>{data.stripeConfigured ? "Stripe test checkout" : "Preview checkout"}<ArrowRight
							size={16}
						/></button
					>
				</form>
				<p class="text-muted-foreground mt-3 text-xs">
					Demo only. Shipping, taxes and payment fulfillment are not enabled.
				</p>
			</aside>
		</div>
	{:else}
		<section>
			<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-xl font-semibold">Manage merchandise</h2>
					<p class="text-muted-foreground text-sm">
						Add products, update prices and track stock by size or color.
					</p>
				</div>
				<button
					onclick={() => openEditor(null)}
					class="bg-primary text-primary-foreground flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
					><Plus size={16} /> Add product</button
				>
			</div>
			<div class="mb-5 grid grid-cols-2 gap-3">
				<div class="rounded-xl border p-4">
					<p class="text-muted-foreground text-xs">Products</p>
					<p class="text-2xl font-bold">{data.products.length}</p>
				</div>
				<div class="rounded-xl border p-4">
					<p class="text-muted-foreground text-xs">Units in stock</p>
					<p class="text-2xl font-bold">
						{data.products.reduce((n, p) => n + p.variants.reduce((s, v) => s + v.stock, 0), 0)}
					</p>
				</div>
			</div>
			{#if adding}
				<form
					method="POST"
					action="?/save"
					use:enhance={() =>
						async ({ result, update }) => {
							await update();
							if (result.type === "success") {
								adding = false;
								editing = null;
								cart = [];
								attempt = crypto.randomUUID();
							}
						}}
					class="bg-card mb-5 space-y-3 rounded-xl border p-5"
				>
					<div class="flex justify-between">
						<h3 class="font-semibold">{editing ? "Edit product" : "New product"}</h3>
						<button type="button" aria-label="Close editor" onclick={() => (adding = false)}
							><X size={18} /></button
						>
					</div>
					<input type="hidden" name="id" value={editing?.id ?? ""} />
					<input type="hidden" name="saveAttempt" value={saveAttempt} />
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="text-xs font-medium"
							>Name<input
								name="name"
								value={editing?.name ?? ""}
								required
								maxlength="100"
								class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
							/></label
						>
						<label class="text-xs font-medium"
							>Price (USD)<input
								name="price"
								type="number"
								step="0.01"
								min="0.50"
								value={editing ? (editing.priceCents / 100).toFixed(2) : ""}
								required
								class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
							/></label
						>
						<label class="text-xs font-medium"
							>Category<select
								name="category"
								value={editing?.category ?? "Apparel"}
								class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
								><option>Apparel</option><option>Accessories</option></select
							></label
						>
						<label class="text-xs font-medium"
							>Image URL (optional)<input
								type="url"
								name="image"
								placeholder="https://..."
								value={editing?.image ?? ""}
								class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
							/></label
						>
					</div>
					<label class="block text-xs font-medium"
						>Description<textarea
							name="description"
							required
							maxlength="500"
							value={editing?.description ?? ""}
							class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
							rows="2"
						></textarea></label
					>
					<label class="block text-xs font-medium"
						>Options and quantities <span class="text-muted-foreground"
							>(one per line: size/color | stock)</span
						><textarea
							name="variants"
							required
							value={editing?.variants.map((v) => v.label + " | " + v.stock).join("\n") ??
								"One size | 0"}
							class="bg-background mt-1 w-full rounded-md border p-2 text-sm"
							rows="4"
						></textarea></label
					>
					<button
						class="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-semibold"
						>Save product</button
					>
				</form>
			{/if}
			<div class="overflow-auto rounded-xl border">
				<table class="w-full text-left text-sm">
					<thead class="bg-muted/60 text-muted-foreground text-xs"
						><tr
							><th class="p-3">Product</th><th class="p-3">Price</th><th class="p-3">Stock</th><th
								class="p-3"><span class="sr-only">Actions</span></th
							></tr
						></thead
					>
					<tbody
						>{#each data.products as p (p.id)}
							<tr class="border-t"
								><td class="p-3"
									><span class="block font-semibold">{p.name}</span><span
										class="text-muted-foreground text-xs">{p.category}</span
									></td
								><td class="p-3">{money(p.priceCents)}</td><td class="p-3"
									>{#each p.variants as v (v.id)}<span
											class="bg-muted mr-1 mb-1 inline-block rounded-full px-2 py-1 text-xs {v.stock ===
											0
												? 'text-destructive'
												: ''}">{v.label}: {v.stock}</span
										>{/each}</td
								><td class="p-3 text-right"
									><button
										onclick={() => openEditor(p)}
										class="rounded-md border px-3 py-1.5 text-xs font-medium">Edit</button
									></td
								></tr
							>
						{/each}</tbody
					>
				</table>
			</div>
			<p class="text-muted-foreground mt-4 flex gap-2 text-xs">
				<Tag size={14} />
				{data.stripeConfigured
					? "Product details use the Stripe sandbox. Stock resets on restart and defaults to zero."
					: "Sandbox stock resets on server restart. No real member or order data is used."}
			</p>
		</section>
	{/if}
</div>
