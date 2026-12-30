<script lang="ts">
	import { Checkbox as CheckboxPrimitive } from "bits-ui";
	import CheckIcon from "@lucide/svelte/icons/check";
	import MinusIcon from "@lucide/svelte/icons/minus";
	import { cn, type WithoutChildrenOrChild } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: className,
		...restProps
	}: WithoutChildrenOrChild<CheckboxPrimitive.RootProps> = $props();
</script>

<CheckboxPrimitive.Root
	bind:ref
	data-slot="checkbox"
	class={cn(
		"peer flex size-7 std:size-5 shrink-0 items-center justify-center rounded-[6px] border shadow-xs transition-shadow outline-none",
		"border-input bg-background",
		/* Unchecked: stronger edge + fill on dark surfaces (e.g. admin cards) */
		"dark:border-muted-foreground/60 dark:bg-muted/50 dark:shadow-sm",
		"data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
		"dark:data-[state=checked]:border-primary dark:data-[state=checked]:bg-primary",
		"focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
		"aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
		"disabled:cursor-not-allowed disabled:opacity-50",
		className
	)}
	bind:checked
	bind:indeterminate
	{...restProps}
>
	{#snippet children({ checked, indeterminate })}
		<div data-slot="checkbox-indicator" class="text-current transition-none">
			{#if checked}
				<CheckIcon class="size-5 std:size-4" />
			{:else if indeterminate}
				<MinusIcon class="size-5 std:size-4" />
			{/if}
		</div>
	{/snippet}
</CheckboxPrimitive.Root>
