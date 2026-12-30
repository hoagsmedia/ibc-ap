<script lang="ts">
	import { Input } from "$lib/components/ui/input/index.js";
	import { cn } from "$lib/utils.js";
	import type { HTMLInputAttributes } from "svelte/elements";

	let {
		value = $bindable(""),
		class: className,
		...rest
	}: Omit<HTMLInputAttributes, "type" | "files" | "value"> & { value?: string } = $props();

	let visible = $state(false);
</script>

<div class="relative">
	<Input {...rest} type={visible ? "text" : "password"} bind:value class={cn("pr-20", className)} />
	<button
		type="button"
		onclick={() => (visible = !visible)}
		class="text-primary focus-visible:ring-ring absolute inset-y-0 right-0 min-w-16 rounded-md px-3 text-base font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
		aria-label={visible ? "Hide password" : "Show password"}
	>
		{visible ? "Hide" : "Show"}
	</button>
</div>
