<script lang="ts">
	import { enhance } from "$app/forms";
	import { invalidateAll } from "$app/navigation";
	import type { PageData } from "./$types";
	import Package from "@lucide/svelte/icons/package";
	import Refresh from "@lucide/svelte/icons/refresh-cw";
	let { orders, demo }: { orders: PageData["orders"]; demo: boolean } = $props();
	type Order = PageData["orders"][number];
	let filter = $state("All orders");
	let query = $state("");
	let selected = $state("");
	let confirming = $state("");
	const status = (order: Order) =>
		order.state === "held"
			? "Awaiting payment"
			: order.state === "expired"
				? "Expired"
				: order.fulfillment === "new"
					? "To pack"
					: order.fulfillment === "packed"
						? "Packed"
						: "Fulfilled";
	const total = (order: Order) => order.items.reduce((sum, l) => sum + l.quantity * l.cents, 0);
	const money = (n: number) =>
		new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);
	let visible = $derived(
		orders.filter(
			(o) =>
				(filter === "All orders" || status(o) === filter) &&
				[o.attempt, ...o.items.flatMap((i) => [i.name, i.label, i.sku])]
					.join(" ")
					.toLowerCase()
					.includes(query.trim().toLowerCase())
		)
	);
</script>

<section class="space-y-5">
	<div class="flex items-center justify-between gap-2">
		<div>
			<h2 class="text-2xl font-bold">Orders</h2>
			<p class="text-muted-foreground text-sm">
				{demo
					? "Sample orders only. No payments or notifications."
					: "Stripe test orders only. No customer notifications."}
			</p>
		</div>
		<button
			class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
			onclick={() => invalidateAll()}><Refresh size={15} /> Refresh</button
		>
	</div>
	<div class="grid grid-cols-3 gap-2">
		{#each ["To pack", "Packed", "Fulfilled"] as stage (stage)}
			<button
				aria-pressed={filter === stage}
				class="bg-card aria-pressed:border-primary aria-pressed:bg-primary/10 rounded-xl border p-3 text-left sm:p-5"
				onclick={() => (filter = filter === stage ? "All orders" : stage)}
			>
				<span class="text-muted-foreground text-xs font-semibold">{stage}</span>
				<span class="block text-2xl font-bold"
					>{orders.filter((o) => status(o) === stage).length}</span
				>
			</button>
		{/each}
	</div>
	<div class="flex flex-wrap gap-2">
		<input
			aria-label="Search orders"
			type="search"
			placeholder="Order number, item or option"
			class="bg-background min-w-0 grow rounded-lg border p-2.5 text-sm"
			bind:value={query}
		/>
		<select
			aria-label="Order status"
			class="bg-background rounded-lg border p-2.5 text-sm"
			bind:value={filter}
		>
			{#each ["All orders", "To pack", "Packed", "Fulfilled", "Awaiting payment", "Expired"] as stage (stage)}<option
					>{stage}</option
				>{/each}
		</select>
	</div>
	<div class="bg-card divide-y overflow-hidden rounded-xl border">
		{#each visible as order (order.attempt)}
			{@const open = selected === order.attempt}
			<article>
				<button
					class="hover:bg-muted/50 flex w-full flex-wrap items-center gap-3 p-4 text-left"
					aria-expanded={open}
					onclick={() => {
						selected = open ? "" : order.attempt;
						confirming = "";
					}}
				>
					<span class="bg-muted hidden rounded-lg p-3 sm:block"><Package size={20} /></span>
					<span class="min-w-0 flex-1"
						><strong class="block text-base">#{order.attempt.slice(0, 8).toUpperCase()}</strong>
						<span class="text-muted-foreground block text-xs"
							>{new Date(order.created_at).toLocaleString("en-US", {
								month: "short",
								day: "numeric",
								hour: "numeric",
								minute: "2-digit"
							})}</span
						></span
					>
					<span
						class="rounded-full px-2.5 py-1 text-xs font-semibold {status(order) === 'To pack'
							? 'bg-amber-500/20'
							: order.state === 'paid'
								? 'bg-green-600/15'
								: 'bg-muted'}">{status(order)}</span
					>
					<span class="text-right text-sm font-semibold"
						>{money(total(order))}<span class="text-muted-foreground block text-xs font-normal"
							>{open ? "Close" : "Details"}</span
						></span
					>
				</button>
				{#if open}
					<div class="bg-muted/25 space-y-3 border-t p-4 text-sm">
						<p class="text-muted-foreground text-xs break-all">Order {order.attempt}</p>
						{#each order.items as item, i (item.sku + i)}
							<div class="flex justify-between gap-3">
								<span class="break-all"
									>{item.quantity} × {item.name ?? item.sku}
									{item.label ? "· " + item.label : ""}</span
								><span>{money(item.cents * item.quantity)}</span>
							</div>
						{/each}
						<div class="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
							<strong
								>{order.state === "paid"
									? demo
										? "Simulated payment"
										: "Paid in sandbox"
									: order.state === "held"
										? "Payment pending · stock reserved"
										: "Expired · stock released"}</strong
							>
							{#if order.state === "paid" && order.fulfillment !== "fulfilled"}
								<form
									method="POST"
									action="?/advance"
									use:enhance={() =>
										async ({ update }) => {
											confirming = "";
											await update();
										}}
									class="flex flex-wrap items-center gap-2"
								>
									<input type="hidden" name="order" value={order.attempt} /><input
										type="hidden"
										name="from"
										value={order.fulfillment}
									/>
									{#if order.fulfillment === "packed" && confirming !== order.attempt}
										<button
											type="button"
											class="bg-card rounded-lg border px-3 py-2 font-semibold"
											onclick={() => (confirming = order.attempt)}>Mark fulfilled</button
										>
									{:else}
										{#if order.fulfillment === "packed"}<button
												type="button"
												onclick={() => (confirming = "")}>Cancel</button
											>{/if}
										<button
											class="bg-primary text-primary-foreground rounded-lg px-4 py-2 font-semibold"
											>{order.fulfillment === "new" ? "Mark packed" : "Confirm fulfillment"}</button
										>
									{/if}
								</form>
							{/if}
						</div>
					</div>
				{/if}
			</article>
		{:else}<p class="p-8 text-center text-muted-foreground">
				{orders.length ? "No matching orders." : "No orders yet."}
			</p>
		{/each}
	</div>
</section>
