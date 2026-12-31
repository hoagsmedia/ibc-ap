<script lang="ts">
	import { enhance } from "$app/forms";
	import type { PageData } from "./$types";
	import { Button } from "$lib/components/ui/button";
	import LoaderCircle from "@lucide/svelte/icons/loader-circle";
	import Minus from "@lucide/svelte/icons/minus";
	import Plus from "@lucide/svelte/icons/plus";
	import Trash2 from "@lucide/svelte/icons/trash-2";
	import Notice from "./Notice.svelte";
	import ProductImage from "./ProductImage.svelte";
	import { money } from "./money";

	type Product = PageData["products"][number];
	export type CartItem = { productId: string; variantId: string; quantity: number };
	export type BagLine = CartItem & { product: Product; option: Product["variants"][number] };

	let {
		cart,
		lines,
		attempt,
		stripeConfigured,
		error,
		validatedCents,
		pending = $bindable(false),
		onchange,
		onclean,
		oncheckout
	}: {
		cart: CartItem[];
		lines: BagLine[];
		attempt: string;
		stripeConfigured: boolean;
		error?: string;
		/** Set after a sample checkout, which never takes a payment. */
		validatedCents?: number;
		pending?: boolean;
		onchange: (line: BagLine, delta: number) => void;
		/** Drops anything the shop no longer sells. */
		onclean: () => void;
		oncheckout: () => void;
	} = $props();

	let list = $state<HTMLElement>();
	let subtotal = $derived(lines.reduce((n, l) => n + l.quantity * l.product.priceCents, 0));
	let missing = $derived(cart.length - lines.length);
	let overStock = $derived(lines.some((l) => l.quantity > l.option.stock));

	function change(line: BagLine, delta: number) {
		const removing = line.quantity + delta <= 0;
		onchange(line, delta);
		// The button that was pressed is gone, so keep keyboard users in the bag.
		if (removing) list?.focus();
	}
</script>

<div bind:this={list} tabindex="-1" class="outline-none">
	{#if cart.length === 0}
		<p class="text-muted-foreground py-6 text-sm">
			Your bag is empty. Pick a size and add something to get started.
		</p>
	{:else}
		<ul class="divide-y">
			{#each lines as line (line.productId + ":" + line.variantId)}
				{@const label = line.product.name + ", " + line.option.label}
				<li class="flex gap-3 py-4">
					<ProductImage
						name={line.product.name}
						category={line.product.category}
						image={line.product.image}
						decorative
						class="size-16 shrink-0 rounded-lg"
					/>
					<div class="min-w-0 flex-1">
						<div class="flex justify-between gap-2 text-sm">
							<span class="min-w-0 font-bold break-words">{line.product.name}</span>
							<span class="font-bold tabular-nums"
								>{money(line.quantity * line.product.priceCents)}</span
							>
						</div>
						<p class="text-muted-foreground text-sm break-words">{line.option.label}</p>
						<div class="mt-2 flex items-center justify-between gap-2">
							<div class="border-input flex items-center rounded-lg border">
								<Button
									variant="ghost"
									size="icon"
									disabled={pending}
									aria-label={"Remove one " + label}
									onclick={() => change(line, -1)}><Minus /></Button
								>
								<span class="min-w-7 text-center text-sm font-bold tabular-nums"
									><span class="sr-only">Quantity </span>{line.quantity}</span
								>
								<Button
									variant="ghost"
									size="icon"
									aria-label={"Add one " + label}
									disabled={pending || line.quantity >= Math.min(10, line.option.stock)}
									onclick={() => change(line, 1)}><Plus /></Button
								>
							</div>
							<Button
								variant="ghost"
								size="icon"
								disabled={pending}
								aria-label={"Remove " + label + " from bag"}
								onclick={() => change(line, -line.quantity)}><Trash2 /></Button
							>
						</div>
						{#if line.quantity > line.option.stock}
							<p class="text-destructive mt-2 text-sm font-semibold">
								{line.option.stock === 0
									? "Now sold out. Remove it to continue."
									: "Only " + line.option.stock + " left. Lower the quantity to continue."}
							</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#if missing > 0}
			<Notice tone="error" class="mb-3">
				{missing === 1 ? "One item is" : missing + " items are"} no longer sold.
				<button type="button" class="font-bold underline" onclick={onclean}>Remove from bag</button>
			</Notice>
		{/if}
	{/if}
</div>

<div class="border-t pt-4">
	<p class="flex justify-between text-lg font-bold">
		<span>Subtotal</span><span class="tabular-nums">{money(subtotal)}</span>
	</p>
	{#if error}<Notice tone="error" class="mt-3">{error}</Notice>{/if}
	{#if validatedCents !== undefined}
		<Notice tone="success" class="mt-3"
			>Demo checkout validated: {money(validatedCents)}. No payment taken.</Notice
		>
	{/if}
	<form
		method="POST"
		action="?/checkout"
		class="mt-3"
		use:enhance={() => {
			pending = true;
			oncheckout();
			return async ({ result, update }) => {
				await update();
				// Stay busy while the browser leaves for Stripe.
				if (result.type !== "redirect") pending = false;
			};
		}}
	>
		<input type="hidden" name="cart" value={JSON.stringify(cart)} />
		<input type="hidden" name="attempt" value={attempt} />
		<Button
			type="submit"
			size="lg"
			class="w-full font-bold"
			disabled={pending || cart.length === 0 || missing > 0 || overStock}
		>
			{#if pending}
				<LoaderCircle class="motion-safe:animate-spin" /> Checking your bag…
			{:else}
				{stripeConfigured ? "Stripe test checkout" : "Preview checkout"}
			{/if}
		</Button>
	</form>
	<p class="text-muted-foreground mt-3 text-xs">
		Demo only. Shipping, taxes and payment fulfillment are not enabled.
	</p>
</div>
