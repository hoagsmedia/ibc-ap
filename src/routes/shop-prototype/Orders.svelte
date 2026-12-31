<script lang="ts">
	import { enhance } from "$app/forms";
	import { invalidateAll } from "$app/navigation";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { PageData } from "./$types";
	import { Button } from "$lib/components/ui/button";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Input } from "$lib/components/ui/input";
	import ChevronDown from "@lucide/svelte/icons/chevron-down";
	import CircleCheck from "@lucide/svelte/icons/circle-check";
	import CircleX from "@lucide/svelte/icons/circle-x";
	import Clock from "@lucide/svelte/icons/clock";
	import LoaderCircle from "@lucide/svelte/icons/loader-circle";
	import Package from "@lucide/svelte/icons/package";
	import PackageCheck from "@lucide/svelte/icons/package-check";
	import Refresh from "@lucide/svelte/icons/refresh-cw";
	import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
	import Undo2 from "@lucide/svelte/icons/undo-2";
	import Filters from "./Filters.svelte";
	import Notice from "./Notice.svelte";
	import { money } from "./money";

	type Order = PageData["orders"][number];
	type Operation = "fulfill" | "expire" | "refund";
	let {
		orders,
		demo,
		error,
		done,
		onstart
	}: {
		orders: Order[];
		demo: boolean;
		error?: string;
		/** Outcome of the last staff action. */
		done?: string;
		/** Called before each action, so older messages can be cleared. */
		onstart: () => void;
	} = $props();

	const looks = {
		"To pack": { icon: Package, class: "border-amber-600/60 bg-amber-500/20" },
		Packed: { icon: PackageCheck, class: "border-green-700/40 bg-green-600/15" },
		Fulfilled: { icon: CircleCheck, class: "bg-muted" },
		"Awaiting payment": { icon: Clock, class: "border-input border-dashed" },
		Expired: { icon: CircleX, class: "bg-muted text-muted-foreground" },
		"Refund pending": { icon: Clock, class: "border-amber-600/60 border-dashed" },
		"Refund failed": { icon: TriangleAlert, class: "border-destructive/60 bg-destructive/10" },
		Refunded: { icon: Undo2, class: "bg-muted text-muted-foreground" }
	};
	type Status = keyof typeof looks;
	const allStatuses = Object.keys(looks) as Status[];
	const status = (order: Order): Status => {
		if (order.refund_status === "succeeded") return "Refunded";
		if (order.refund_status === "pending") return "Refund pending";
		if (order.refund_status === "failed") return "Refund failed";
		if (order.state === "held") return "Awaiting payment";
		if (order.state === "expired") return "Expired";
		return order.fulfillment === "new"
			? "To pack"
			: order.fulfillment === "packed"
				? "Packed"
				: "Fulfilled";
	};
	const explanation = (order: Order) => {
		if (order.refund_status === "succeeded")
			return order.fulfillment === "fulfilled"
				? "Refunded. No automatic restock."
				: "Refunded. Stock returned.";
		if (order.refund_status === "pending") return "Refund pending. Fulfillment is paused.";
		if (order.refund_status === "failed") return "Refund failed. Review in Stripe.";
		if (order.state === "held") return "Payment pending. Stock is reserved.";
		if (order.state === "expired") return "Expired. Stock released.";
		return demo ? "Simulated payment" : "Paid in sandbox";
	};
	const number = (order: Order) => "#" + order.attempt.slice(0, 8).toUpperCase();
	const total = (order: Order) => order.items.reduce((sum, l) => sum + l.quantity * l.cents, 0);
	const itemName = (item: Order["items"][number]) =>
		(item.name ?? item.sku) + (item.label ? ", " + item.label : "");

	let filter = $state("All");
	let query = $state("");
	let selected = $state("");
	let actedOn = $state("");
	let busy = $state("");
	let refreshing = $state(false);
	let confirming = $state<{ order: Order; operation: Operation } | null>(null);

	let filters = $derived([
		{ value: "All", count: orders.length },
		...allStatuses
			.map((value) => ({ value, count: orders.filter((o) => status(o) === value).length }))
			// The three packing stages always show. The rest appear when there is something in them.
			.filter(({ value, count }, i) => i < 3 || count > 0 || value === filter)
	]);
	let visible = $derived(
		orders.filter(
			(o) =>
				(filter === "All" || status(o) === filter) &&
				[o.attempt, ...o.items.flatMap((i) => [i.name, i.label, i.sku])]
					.join(" ")
					.toLowerCase()
					.includes(query.trim().replace(/^#/, "").toLowerCase())
		)
	);
	/** Show the outcome beside the order when it is still open, otherwise above the list. */
	let inlineResult = $derived(selected === actedOn && visible.some((o) => o.attempt === actedOn));
	let prompt = $derived.by(() => {
		if (!confirming) return null;
		const { order, operation } = confirming;
		if (operation === "fulfill")
			return {
				title: "Mark this order fulfilled?",
				body: "Do this after the items have been handed over. It can't be undone here.",
				button: "Confirm fulfillment"
			};
		if (operation === "expire")
			return {
				title: "Expire this checkout?",
				body: "This closes the unpaid checkout. Stock is released once Stripe confirms. If the customer has already paid, the order becomes paid instead.",
				button: "Confirm expiry"
			};
		if (order.refund_status === "pending")
			return {
				title: "Check this refund?",
				body: "This checks the original full refund with Stripe, or retries it if it never went through. It won't refund twice.",
				button: "Confirm refund check"
			};
		return {
			title: "Refund " + money(total(order)) + "?",
			body:
				order.fulfillment === "fulfilled"
					? "The full amount goes back to the customer. These items were already handed over, so stock won't change."
					: order.fulfillment === "packed"
						? "The full amount goes back to the customer. Put the packed items back on the shelf. Stock is returned when the refund succeeds."
						: "The full amount goes back to the customer. Stock is returned when the refund succeeds.",
			button: "Confirm refund " + money(total(order))
		};
	});

	const submit: SubmitFunction = ({ formData }) => {
		busy = String(formData.get("operation") ?? "advance");
		actedOn = String(formData.get("order"));
		onstart();
		return async ({ update }) => {
			await update();
			busy = "";
			confirming = null;
		};
	};
	async function refresh() {
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}
</script>

{#snippet result()}
	{#if error}<Notice tone="error">{error}</Notice>
	{:else if done}<Notice tone="success">{done}</Notice>{/if}
{/snippet}

{#snippet items(order: Order)}
	<ul class="space-y-2">
		{#each order.items as item, i (item.sku + i)}
			<li class="flex justify-between gap-4 text-sm">
				<span class="min-w-0 break-words"
					><strong class="tabular-nums">{item.quantity} ×</strong> {itemName(item)}</span
				>
				<span class="tabular-nums">{money(item.cents * item.quantity)}</span>
			</li>
		{/each}
	</ul>
{/snippet}

<section>
	<div class="flex items-start justify-between gap-3">
		<div>
			<h2 class="text-2xl font-bold">Orders</h2>
			<p class="text-muted-foreground text-sm">
				{demo
					? "Sample orders only. No payments or notifications."
					: "Stripe test orders only. No customer notifications."}
			</p>
		</div>
		<Button variant="outline" disabled={refreshing} onclick={refresh}>
			<Refresh class={refreshing ? "motion-safe:animate-spin" : ""} />
			{refreshing ? "Refreshing…" : "Refresh"}
		</Button>
	</div>

	{#if !inlineResult && (error || done)}<div class="mt-4">{@render result()}</div>{/if}

	{#if orders.length === 0}
		<p class="text-muted-foreground bg-card mt-5 rounded-xl border p-8 text-center text-sm">
			No orders yet. They appear here after checkout.
		</p>
	{:else}
		<div class="mt-5 space-y-3">
			<Input
				aria-label="Search orders"
				type="search"
				placeholder="Order number, item or option"
				class="bg-card"
				bind:value={query}
			/>
			<Filters label="Order status" options={filters} bind:value={filter} />
		</div>
		<ul class="bg-card mt-4 divide-y overflow-hidden rounded-xl border">
			{#each visible as order (order.attempt)}
				{@const open = selected === order.attempt}
				{@const look = looks[status(order)]}
				{@const Icon = look.icon}
				<li>
					<button
						type="button"
						class="hover:bg-muted/50 focus-visible:outline-ring grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 md:grid-cols-[11rem_minmax(0,1fr)_auto_7rem]"
						aria-expanded={open}
						onclick={() => (selected = open ? "" : order.attempt)}
					>
						<span>
							<strong class="block tabular-nums">{number(order)}</strong>
							<span class="text-muted-foreground block text-xs"
								>{new Date(order.created_at).toLocaleString("en-US", {
									month: "short",
									day: "numeric",
									hour: "numeric",
									minute: "2-digit"
								})}</span
							>
						</span>
						<span
							class="order-last col-span-full line-clamp-2 text-sm break-words md:order-none md:col-span-1"
							>{order.items.map((i) => i.quantity + " × " + itemName(i)).join("; ")}</span
						>
						<span
							class="col-start-1 row-start-2 inline-flex w-fit items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-semibold md:col-auto md:row-auto {look.class}"
							><Icon class="size-4 shrink-0" aria-hidden="true" />{status(order)}</span
						>
						<span
							class="col-start-2 row-span-2 row-start-1 flex items-center justify-end gap-2 font-bold tabular-nums md:col-auto md:row-auto"
							>{money(total(order))}
							<ChevronDown
								class="size-5 shrink-0 transition-transform motion-reduce:transition-none {open
									? 'rotate-180'
									: ''}"
								aria-hidden="true"
							/></span
						>
					</button>
					{#if open}
						<div class="bg-background space-y-4 border-t p-4">
							{#if inlineResult}{@render result()}{/if}
							{@render items(order)}
							<p class="border-t pt-3 text-sm font-semibold">{explanation(order)}</p>
							{#if order.state === "held" && order.unbound}
								<Notice tone="info">Session missing. Check Stripe before releasing stock.</Notice>
							{/if}
							<div class="flex flex-wrap items-center gap-3">
								{#if order.state === "paid" && !order.refund_status && order.fulfillment === "new"}
									<form method="POST" action="?/advance" use:enhance={submit}>
										<input type="hidden" name="order" value={order.attempt} />
										<input type="hidden" name="from" value="new" />
										<Button type="submit" class="font-bold" disabled={!!busy}>
											{#if busy === "advance"}<LoaderCircle class="motion-safe:animate-spin" />{/if}
											Mark packed
										</Button>
									</form>
								{:else if order.state === "paid" && !order.refund_status && order.fulfillment === "packed"}
									<Button
										class="font-bold"
										disabled={!!busy}
										onclick={() => (confirming = { order, operation: "fulfill" })}
										>Mark fulfilled</Button
									>
								{/if}
								{#if !demo && order.state === "held"}
									<form method="POST" action="?/payment" use:enhance={submit}>
										<input type="hidden" name="order" value={order.attempt} />
										<Button
											type="submit"
											variant="outline"
											name="operation"
											value="check"
											disabled={!!busy}
										>
											{#if busy === "check"}<LoaderCircle class="motion-safe:animate-spin" />{/if}
											Check Stripe
										</Button>
									</form>
									<Button
										variant="destructive"
										class="text-red-800 dark:text-red-300"
										disabled={!!busy}
										onclick={() => (confirming = { order, operation: "expire" })}
										>Expire checkout</Button
									>
								{:else if !demo && order.state === "paid" && (!order.refund_status || order.refund_status === "pending")}
									<Button
										variant={order.refund_status ? "outline" : "destructive"}
										class={order.refund_status ? "" : "text-red-800 dark:text-red-300"}
										disabled={!!busy}
										onclick={() => (confirming = { order, operation: "refund" })}
										>{order.refund_status
											? "Check refund"
											: "Refund " + money(total(order))}</Button
									>
								{/if}
							</div>
							<p class="text-muted-foreground text-xs break-all">Full order ID: {order.attempt}</p>
						</div>
					{/if}
				</li>
			{:else}
				<li class="p-8 text-center text-sm">
					<p>No matching orders.</p>
					<Button
						variant="outline"
						class="mt-3"
						onclick={() => {
							query = "";
							filter = "All";
						}}>Clear filters</Button
					>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<Dialog.Root
	bind:open={
		() => !!confirming,
		(open) => {
			if (!open && !busy) confirming = null;
		}
	}
>
	<Dialog.Content>
		{#if confirming && prompt}
			{@const { order, operation } = confirming}
			<Dialog.Header class="text-left">
				<Dialog.Title>{prompt.title}</Dialog.Title>
				<Dialog.Description class="text-sm">{prompt.body}</Dialog.Description>
			</Dialog.Header>
			<div class="bg-muted space-y-3 rounded-lg p-4">
				<p class="flex justify-between gap-4 text-sm font-bold">
					<span>Order {number(order)}</span><span class="tabular-nums">{money(total(order))}</span>
				</p>
				{@render items(order)}
			</div>
			<form
				method="POST"
				action={operation === "fulfill" ? "?/advance" : "?/payment"}
				use:enhance={submit}
				class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"
			>
				<input type="hidden" name="order" value={order.attempt} />
				<input type="hidden" name="from" value={order.fulfillment} />
				{#if operation !== "fulfill"}<input type="hidden" name="confirm" value={operation} />{/if}
				<!-- First in the DOM, so the dialog opens with the safe choice focused. -->
				<Button variant="outline" disabled={!!busy} onclick={() => (confirming = null)}
					>Cancel</Button
				>
				<Button
					type="submit"
					name={operation === "fulfill" ? undefined : "operation"}
					value={operation === "fulfill" ? undefined : operation}
					disabled={!!busy}
					class="font-bold {operation === 'fulfill' || order.refund_status
						? ''
						: 'bg-red-700 text-white hover:bg-red-800'}"
				>
					{#if busy}<LoaderCircle class="motion-safe:animate-spin" /> Working…{:else}{prompt.button}{/if}
				</Button>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
