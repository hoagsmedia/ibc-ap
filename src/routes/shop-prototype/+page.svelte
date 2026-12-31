<script lang="ts">
	import type { PageProps } from "./$types";
	import { Button } from "$lib/components/ui/button";
	import * as Sheet from "$lib/components/ui/sheet";
	import ShoppingBag from "@lucide/svelte/icons/shopping-bag";
	import Bag, { type BagLine, type CartItem } from "./Bag.svelte";
	import Inventory from "./Inventory.svelte";
	import Notice from "./Notice.svelte";
	import Orders from "./Orders.svelte";
	import ProductCard from "./ProductCard.svelte";
	import { money } from "./money";

	let { data, form }: PageProps = $props();
	type Product = (typeof data.products)[number];
	const tabs = { shop: "Shop", inventory: "Manage inventory", orders: "Orders" } as const;
	type Tab = keyof typeof tabs;

	let tab = $state<Tab>("shop");
	let selections = $state<Record<string, string>>({});
	let cart = $state<CartItem[]>([]);
	let attempt = $state(crypto.randomUUID());
	let bagOpen = $state(false);
	let checkingOut = $state(false);
	let announcement = $state("");

	// Each result shows next to the control that caused it, until the next action makes it stale.
	let source = $state<Tab | "">("");
	let stale = $state.raw<PageProps["form"]>(null);
	let result = $derived(form === stale ? null : form);
	function begin(from: Tab) {
		source = from;
		stale = form;
	}

	let lines = $derived<BagLine[]>(
		cart.flatMap((item) => {
			const product = data.products.find((p) => p.id === item.productId);
			const option = product?.variants.find((v) => v.id === item.variantId);
			return product && option ? [{ ...item, product, option }] : [];
		})
	);
	let subtotal = $derived(lines.reduce((n, l) => n + l.quantity * l.product.priceCents, 0));
	let count = $derived(cart.reduce((n, item) => n + item.quantity, 0));

	function selection(product: Product) {
		return (
			product.variants.find((v) => v.id === selections[product.id]) ??
			product.variants.find((v) => v.stock > 0) ??
			product.variants[0]
		);
	}
	const inBag = (productId: string, variantId: string) =>
		cart.find((c) => c.productId === productId && c.variantId === variantId)?.quantity ?? 0;

	/** Any change to the bag is a new checkout attempt; an unchanged bag keeps its attempt. */
	function setCart(next: CartItem[]) {
		cart = next;
		attempt = crypto.randomUUID();
		stale = form;
	}
	function add(product: Product) {
		const variant = selection(product);
		const quantity = inBag(product.id, variant.id);
		if (checkingOut || quantity >= Math.min(10, variant.stock)) return;
		setCart(
			quantity
				? cart.map((c) =>
						c.productId === product.id && c.variantId === variant.id
							? { ...c, quantity: quantity + 1 }
							: c
					)
				: [...cart, { productId: product.id, variantId: variant.id, quantity: 1 }]
		);
		announcement = `${product.name}, ${variant.label} added. ${count} in bag, subtotal ${money(subtotal)}.`;
	}
	function change(line: BagLine, delta: number) {
		const quantity = line.quantity + delta;
		if (delta > 0 && quantity > Math.min(10, line.option.stock)) return;
		setCart(
			cart
				.map((c) =>
					c.productId === line.productId && c.variantId === line.variantId ? { ...c, quantity } : c
				)
				.filter((c) => c.quantity > 0)
		);
		announcement = `${line.product.name}, ${line.option.label}: ${Math.max(quantity, 0)} in bag. Subtotal ${money(subtotal)}.`;
	}
</script>

{#snippet bag()}
	<Bag
		{cart}
		{lines}
		{attempt}
		stripeConfigured={data.stripeConfigured}
		error={source === "shop" ? result?.message : undefined}
		validatedCents={result?.demoCheckout ? result.totalCents : undefined}
		bind:pending={checkingOut}
		onchange={change}
		onclean={() =>
			setCart(
				lines.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity }))
			)}
		oncheckout={() => begin("shop")}
	/>
{/snippet}

<svelte:head><title>Club Shop | IBC prototype</title></svelte:head>

<!-- The site column is narrow. On large screens the shop grows past it, evenly on both sides. -->
<div
	class="pt-6 pb-10 lg:mx-[calc((100%-min(72rem,100vw-5rem))/2)] {tab === 'shop' && count > 0
		? 'max-lg:pb-32'
		: ''}"
>
	<header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
		<div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
			<h1 class="text-3xl font-bold tracking-tight">Club shop</h1>
			<p class="text-sm font-semibold text-amber-800 dark:text-amber-300">
				Prototype: no real payments
			</p>
		</div>
		{#if data.manager}
			<nav aria-label="Shop sections" class="bg-muted flex w-full rounded-xl p-1 sm:w-auto">
				{#each Object.entries(tabs) as [id, label] (id)}
					<button
						type="button"
						aria-current={tab === id ? "page" : undefined}
						onclick={() => (tab = id as Tab)}
						class="aria-[current]:bg-card dark:aria-[current]:bg-secondary focus-visible:outline-ring text-muted-foreground aria-[current]:text-foreground min-h-11 grow rounded-lg px-2.5 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-1 aria-[current]:shadow-sm sm:px-4"
						>{label}</button
					>
				{/each}
			</nav>
		{/if}
	</header>

	<div class="mt-4 space-y-3 empty:hidden">
		{#if result?.message && !source}<Notice tone="error">{result.message}</Notice>{/if}
		{#if data.checkout === "returned"}
			<Notice tone="info"
				>Returned from test checkout. Payment has not been verified; no order was fulfilled.</Notice
			>
		{:else if data.checkout === "cancelled"}
			<Notice tone="info">Test checkout cancelled.</Notice>
		{/if}
	</div>

	{#if tab === "shop"}
		<div class="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<section aria-label="Merchandise">
				{#if data.products.length === 0}
					<div class="bg-card rounded-2xl border p-8 text-center">
						<h2 class="text-xl font-bold">Nothing on the shelf yet</h2>
						<p class="text-muted-foreground mt-1 text-sm">
							{data.manager
								? "Add a product to open the shop."
								: "Check back soon for club merchandise."}
						</p>
						{#if data.manager}
							<Button class="mt-4" onclick={() => (tab = "inventory")}>Go to inventory</Button>
						{/if}
					</div>
				{:else}
					<div class="grid gap-x-7 gap-y-12 sm:grid-cols-2">
						{#each data.products as product (product.id)}
							{@const selected = selection(product)}
							<ProductCard
								{product}
								{selected}
								inBag={inBag(product.id, selected.id)}
								onselect={(id) => (selections[product.id] = id)}
								onadd={() => add(product)}
							/>
						{/each}
					</div>
				{/if}
			</section>
			<aside
				aria-label="Your bag"
				class="bg-card sticky top-28 hidden max-h-[calc(100dvh-8rem)] self-start overflow-y-auto rounded-2xl border p-5 lg:block"
			>
				<h2 class="flex items-center justify-between text-xl font-bold">
					Your bag <span class="text-muted-foreground text-sm tabular-nums"
						>{count} {count === 1 ? "item" : "items"}</span
					>
				</h2>
				{@render bag()}
			</aside>
		</div>
		{#if count > 0}
			<div
				class="bg-card fixed inset-x-0 bottom-0 z-40 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
			>
				<Button size="lg" class="w-full justify-between font-bold" onclick={() => (bagOpen = true)}>
					<span class="flex items-center gap-2"><ShoppingBag /> View bag ({count})</span>
					<span class="tabular-nums">{money(subtotal)}</span>
				</Button>
			</div>
		{/if}
		<Sheet.Root bind:open={bagOpen}>
			<Sheet.Content
				side="bottom"
				class="bg-card max-h-[88dvh] gap-0 overflow-y-auto rounded-t-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:hidden [&>button]:top-3 [&>button]:right-3 [&>button]:flex [&>button]:size-11 [&>button]:items-center [&>button]:justify-center [&>button]:opacity-100 [&>button_svg]:size-6"
			>
				<Sheet.Title class="text-xl font-bold">Your bag</Sheet.Title>
				<Sheet.Description class="sr-only">Review items and check out.</Sheet.Description>
				{@render bag()}
			</Sheet.Content>
		</Sheet.Root>
		<p class="sr-only" aria-live="polite">{announcement}</p>
	{:else if data.manager}
		<div class="mt-6">
			{#if tab === "orders"}
				<Orders
					orders={data.orders}
					demo={!data.stripeConfigured}
					error={source === "orders" ? result?.message : undefined}
					done={result?.advanced}
					onstart={() => begin("orders")}
				/>
			{:else}
				<Inventory
					products={data.products}
					reserved={data.reserved}
					stripeConfigured={data.stripeConfigured}
					error={source === "inventory" ? result?.message : undefined}
					saved={!!result?.saved}
					onstart={() => begin("inventory")}
					onsaved={() => {
						cart = [];
						attempt = crypto.randomUUID();
					}}
				/>
			{/if}
		</div>
	{/if}
</div>
