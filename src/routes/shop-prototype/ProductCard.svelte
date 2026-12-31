<script lang="ts">
	import type { PageData } from "./$types";
	import { Button } from "$lib/components/ui/button";
	import ProductImage from "./ProductImage.svelte";
	import { money } from "./money";

	type Product = PageData["products"][number];
	let {
		product,
		selected,
		inBag,
		onselect,
		onadd
	}: {
		product: Product;
		selected: Product["variants"][number];
		/** How many of the selected option are already in the bag. */
		inBag: number;
		onselect: (variantId: string) => void;
		onadd: () => void;
	} = $props();

	let soldOut = $derived(product.variants.every((v) => v.stock === 0));
	let full = $derived(inBag >= Math.min(10, selected.stock));
</script>

<article class="flex flex-col">
	<div class="relative">
		<ProductImage
			name={product.name}
			category={product.category}
			image={product.image}
			dimmed={soldOut}
			class="aspect-[4/3] rounded-2xl"
		/>
		{#if !product.image}
			<span
				class="bg-background/90 text-muted-foreground absolute top-3 left-3 rounded-md px-2 py-0.5 text-xs"
				>Sample item</span
			>
		{/if}
	</div>

	<div class="mt-4 flex items-baseline justify-between gap-3">
		<h3 class="min-w-0 text-xl leading-tight font-bold break-words">{product.name}</h3>
		<p class="text-xl leading-tight font-bold tabular-nums">{money(product.priceCents)}</p>
	</div>
	<p class="text-muted-foreground mt-1 text-sm">{product.description}</p>

	<div class="mt-auto pt-4">
		{#if product.variants.length === 1}
			<p class="text-sm font-semibold">{selected.label}</p>
		{:else if product.variants.length <= 6}
			<fieldset>
				<legend class="sr-only">Size or color for {product.name}</legend>
				<div class="flex flex-wrap gap-2">
					{#each product.variants as option (option.id)}
						<label
							class="border-input bg-card has-checked:border-primary has-checked:bg-primary/12 has-checked:ring-primary has-focus-visible:outline-ring has-disabled:text-muted-foreground has-disabled:border-border has-disabled:bg-muted flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-semibold has-checked:ring-1 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-disabled:cursor-not-allowed has-disabled:line-through"
						>
							<input
								type="radio"
								class="sr-only"
								name={"option-" + product.id}
								value={option.id}
								checked={option.id === selected.id}
								disabled={option.stock === 0}
								onchange={() => onselect(option.id)}
							/>
							{option.label}{#if option.stock === 0}<span class="sr-only">, sold out</span>{/if}
						</label>
					{/each}
				</div>
			</fieldset>
		{:else}
			<label class="block text-sm font-semibold"
				>Size or color
				<select
					value={selected.id}
					onchange={(e) => onselect(e.currentTarget.value)}
					class="border-input bg-card focus-visible:outline-ring mt-1 h-12 w-full rounded-lg border px-3 text-sm focus-visible:outline-3 focus-visible:outline-offset-2"
				>
					{#each product.variants as option (option.id)}
						<option value={option.id} disabled={option.stock === 0}
							>{option.label}{option.stock === 0 ? " (sold out)" : ""}</option
						>
					{/each}
				</select>
			</label>
		{/if}

		<p
			class="mt-3 text-sm font-semibold {selected.stock === 0
				? 'text-destructive'
				: selected.stock <= 3
					? 'text-amber-800 dark:text-amber-300'
					: 'text-green-800 dark:text-green-300'}"
		>
			{selected.stock === 0
				? "Sold out"
				: selected.stock <= 3
					? "Only " + selected.stock + " left"
					: "In stock"}
		</p>
		<Button size="lg" class="mt-2 w-full font-bold" disabled={full} onclick={onadd}>
			{selected.stock === 0
				? "Sold out"
				: full
					? selected.stock < 10
						? "All we have is in your bag"
						: "Limit of 10 in your bag"
					: "Add to bag"}
		</Button>
	</div>
</article>
