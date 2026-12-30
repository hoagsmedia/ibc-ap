<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { textSize } from "$lib/text-size.svelte";
	import AArrowDown from "@lucide/svelte/icons/a-arrow-down";
	import AArrowUp from "@lucide/svelte/icons/a-arrow-up";
	import { onMount } from "svelte";

	let { showLabel = false, class: className = "" }: { showLabel?: boolean; class?: string } =
		$props();

	/** Saved pages are built with large text, so wait for the browser before showing its choice. */
	let mounted = $state(false);
	onMount(() => (mounted = true));

	const large = $derived(!mounted || textSize.large);
	const label = $derived(large ? "Use normal text" : "Use large text");
</script>

<Button
	type="button"
	variant="outline"
	size={showLabel ? "default" : "icon"}
	class={className}
	onclick={() => (textSize.large = !textSize.large)}
	aria-label={showLabel ? undefined : label}
	title={showLabel ? undefined : label}
>
	{#if large}<AArrowDown class="size-6" />{:else}<AArrowUp class="size-6" />{/if}
	{#if showLabel}{label}{/if}
</Button>
