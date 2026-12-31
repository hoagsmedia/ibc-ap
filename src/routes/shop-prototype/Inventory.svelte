<script lang="ts">
	import { tick } from "svelte";
	import { enhance } from "$app/forms";
	import type { PageData } from "./$types";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Textarea } from "$lib/components/ui/textarea";
	import LoaderCircle from "@lucide/svelte/icons/loader-circle";
	import Plus from "@lucide/svelte/icons/plus";
	import X from "@lucide/svelte/icons/x";
	import Filters from "./Filters.svelte";
	import Notice from "./Notice.svelte";
	import ProductImage from "./ProductImage.svelte";
	import { money } from "./money";

	type Product = PageData["products"][number];
	let {
		products,
		reserved,
		stripeConfigured,
		error,
		saved,
		onstart,
		onsaved
	}: {
		products: Product[];
		reserved: PageData["reserved"];
		stripeConfigured: boolean;
		error?: string;
		saved: boolean;
		/** Called when the editor opens or saves, so older messages can be cleared. */
		onstart: () => void;
		onsaved: () => void;
	} = $props();

	const levels: Record<string, (stock: number) => boolean> = {
		All: () => true,
		"Low stock": (n) => n > 0 && n <= 3,
		"Sold out": (n) => n === 0
	};
	let level = $state("All");
	let search = $state("");
	const atLevel = (name: string) =>
		products.filter((p) => p.variants.some((v) => levels[name](v.stock)));
	let filters = $derived(
		Object.keys(levels).map((value) => ({ value, count: atLevel(value).length }))
	);
	let visible = $derived(
		atLevel(level).filter((p) =>
			[p.name, p.category, ...p.variants.map((v) => v.label)]
				.join(" ")
				.toLowerCase()
				.includes(search.trim().toLowerCase())
		)
	);
	let units = $derived(products.flatMap((p) => p.variants).reduce((n, v) => n + v.stock, 0));

	type Draft = {
		id: string;
		name: string;
		price: string;
		category: Product["category"];
		image: string;
		description: string;
		options: { id: string; label: string; stock: number; existing: boolean }[];
	};
	let draft = $state<Draft | null>(null);
	let saveAttempt = $state("");
	let saving = $state(false);
	let heading = $state<HTMLElement>();

	const blankOption = (label = "") => ({
		id: crypto.randomUUID(),
		label,
		stock: 0,
		existing: false
	});
	async function show(next: Draft | null) {
		draft = next;
		// The list and editor swap places, so move focus and scroll with them.
		await tick();
		heading?.focus();
	}
	function edit(p: Product | null) {
		onstart();
		saveAttempt = crypto.randomUUID();
		show({
			id: p?.id ?? "",
			name: p?.name ?? "",
			price: p ? (p.priceCents / 100).toFixed(2) : "",
			category: p?.category ?? "Apparel",
			image: p?.image ?? "",
			description: p?.description ?? "",
			options: p ? p.variants.map((v) => ({ ...v, existing: true })) : [blankOption("One size")]
		});
	}
</script>

{#if draft}
	<section class="mx-auto max-w-3xl">
		<h2 bind:this={heading} tabindex="-1" class="scroll-mt-28 text-2xl font-bold outline-none">
			{draft.id ? "Edit product" : "New product"}
		</h2>
		<form
			method="POST"
			action="?/save"
			class="mt-5 space-y-6"
			use:enhance={() => {
				saving = true;
				onstart();
				return async ({ result, update }) => {
					await update({ reset: false });
					saving = false;
					if (result.type === "success") {
						onsaved();
						await show(null);
					}
				};
			}}
		>
			<input type="hidden" name="id" value={draft.id} />
			<input type="hidden" name="saveAttempt" value={saveAttempt} />
			<div class="grid gap-5 sm:grid-cols-[12rem_1fr]">
				<ProductImage
					name={draft.name}
					category={draft.category}
					image={/^https:\/\/\S+$/.test(draft.image) ? draft.image : ""}
					decorative
					class="aspect-[4/3] w-48 self-start rounded-xl sm:w-full"
				/>
				<div class="grid gap-4 sm:grid-cols-2">
					<label class="text-sm font-semibold sm:col-span-2"
						>Name<Input
							name="name"
							bind:value={draft.name}
							required
							maxlength={100}
							class="bg-card mt-1"
						/></label
					>
					<label class="text-sm font-semibold"
						>Price (USD)<Input
							name="price"
							type="number"
							inputmode="decimal"
							step="0.01"
							min="0.50"
							bind:value={draft.price}
							required
							class="bg-card mt-1"
						/></label
					>
					<label class="text-sm font-semibold"
						>Category<select
							name="category"
							bind:value={draft.category}
							class="border-input bg-card focus-visible:outline-ring std:h-10 mt-1 h-12 w-full rounded-md border px-3 text-base font-normal focus-visible:outline-3 focus-visible:outline-offset-2"
							><option>Apparel</option><option>Accessories</option></select
						></label
					>
				</div>
			</div>
			<label class="block text-sm font-semibold"
				>Description<Textarea
					name="description"
					required
					maxlength={500}
					rows={2}
					bind:value={draft.description}
					class="bg-card mt-1"
				/></label
			>
			<label class="block text-sm font-semibold"
				>Image URL (optional)<Input
					type="url"
					name="image"
					placeholder="https://..."
					bind:value={draft.image}
					class="bg-card mt-1"
				/></label
			>
			<fieldset>
				<legend class="text-lg font-bold">Sizes and colors</legend>
				<p class="text-muted-foreground text-sm">
					Available is what shoppers can buy now{stripeConfigured
						? ", not counting reserved units"
						: ""}.
				</p>
				<div class="mt-3 space-y-3">
					{#each draft.options as option, i (option.id)}
						<div class="flex items-end gap-2">
							<label class="min-w-0 flex-1 text-sm font-semibold"
								>Option {i + 1}<Input
									name="option"
									required
									maxlength={60}
									placeholder="Medium · Navy"
									readonly={stripeConfigured && option.existing}
									bind:value={option.label}
									class="bg-card read-only:bg-muted mt-1"
								/></label
							>
							<label class="w-28 text-sm font-semibold"
								>Available<Input
									name="quantity"
									type="number"
									inputmode="numeric"
									min="0"
									max="9999"
									required
									bind:value={option.stock}
									class="bg-card mt-1"
								/></label
							>
							{#if draft.options.some((o) => !o.existing) && draft.options.length > 1}
								<!-- Existing options cannot be removed here; hold the space so fields line up. -->
								<Button
									variant="ghost"
									size="icon-lg"
									class={option.existing ? "invisible" : ""}
									aria-label={"Remove option " + (i + 1)}
									onclick={() => draft?.options.splice(i, 1)}><X /></Button
								>
							{/if}
						</div>
					{/each}
				</div>
				<Button
					variant="outline"
					class="mt-3"
					disabled={draft.options.length >= 20}
					onclick={() => draft?.options.push(blankOption())}><Plus /> Add option</Button
				>
			</fieldset>
			{#if error}<Notice tone="error">{error}</Notice>{/if}
			<div class="flex flex-wrap gap-3 border-t pt-5">
				<Button type="submit" size="lg" class="font-bold" disabled={saving}>
					{#if saving}<LoaderCircle class="motion-safe:animate-spin" /> Saving…{:else}Save product{/if}
				</Button>
				<Button variant="outline" size="lg" disabled={saving} onclick={() => show(null)}
					>Cancel</Button
				>
			</div>
		</form>
	</section>
{:else}
	<section>
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h2 bind:this={heading} tabindex="-1" class="scroll-mt-28 text-2xl font-bold outline-none">
					Manage merchandise
				</h2>
				<p class="text-muted-foreground text-sm">
					{products.length}
					{products.length === 1 ? "product" : "products"}, {units}
					{units === 1 ? "unit" : "units"} available
				</p>
			</div>
			<Button class="font-bold" onclick={() => edit(null)}><Plus /> Add product</Button>
		</div>
		{#if saved}
			<Notice tone="success" class="mt-4">Product saved. The shop is up to date.</Notice>
		{/if}

		{#if products.length === 0}
			<p class="text-muted-foreground bg-card mt-5 rounded-xl border p-8 text-center text-sm">
				No merchandise yet. Add a product to open the shop.
			</p>
		{:else}
			<div class="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
				<Input
					aria-label="Find merchandise"
					placeholder="Find a product, size or color"
					type="search"
					class="bg-card"
					bind:value={search}
				/>
				<Filters label="Stock level" options={filters} bind:value={level} />
			</div>
			<ul class="bg-card mt-4 divide-y rounded-xl border">
				{#each visible as p (p.id)}
					<li
						class="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 p-4 lg:grid-cols-[4rem_14rem_minmax(0,1fr)_auto] lg:items-center"
					>
						<ProductImage
							name={p.name}
							category={p.category}
							image={p.image}
							decorative
							class="size-16 rounded-lg"
						/>
						<div class="min-w-0">
							<h3 class="font-bold break-words">{p.name}</h3>
							<p class="flex flex-wrap gap-x-2 text-sm">
								<span class="font-semibold tabular-nums">{money(p.priceCents)}</span>
								<span class="text-muted-foreground">{p.category}</span>
							</p>
						</div>
						<Button
							variant="outline"
							size="sm"
							class="lg:order-last"
							aria-label={"Edit " + p.name}
							onclick={() => edit(p)}>Edit</Button
						>
						<ul class="col-span-full flex flex-wrap gap-2 lg:col-span-1">
							{#each p.variants as v (v.id)}
								{@const held = reserved[p.id + "/" + v.id]}
								<li
									class="rounded-lg border px-3 py-1.5 text-sm {v.stock === 0
										? 'border-destructive/50 bg-destructive/10'
										: v.stock <= 3
											? 'border-amber-600/50 bg-amber-500/15'
											: 'bg-background'}"
								>
									<span>{v.label}</span>
									<strong class="ml-1 tabular-nums"
										>{v.stock === 0
											? "Sold out"
											: v.stock <= 3
												? v.stock + " left"
												: v.stock}</strong
									>
									{#if held}<span class="text-muted-foreground ml-1">({held} reserved)</span>{/if}
								</li>
							{/each}
						</ul>
					</li>
				{:else}
					<li class="p-8 text-center text-sm">
						<p>No matching products.</p>
						<Button
							variant="outline"
							class="mt-3"
							onclick={() => {
								search = "";
								level = "All";
							}}>Clear filters</Button
						>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="text-muted-foreground mt-4 text-xs">
			{stripeConfigured
				? "Product details use the Stripe sandbox. Available stock excludes active reservations."
				: "Sandbox stock resets on server restart. No real member or order data is used."}
		</p>
	</section>
{/if}
