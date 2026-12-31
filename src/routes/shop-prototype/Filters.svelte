<script lang="ts">
	let {
		label,
		options,
		value = $bindable()
	}: { label: string; options: { value: string; count: number }[]; value: string } = $props();
</script>

<!-- Scrolls sideways on phones; the negative margin lets chips run to the screen edge. -->
<div
	role="group"
	aria-label={label}
	class="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0"
>
	{#each options as option (option.value)}
		<button
			type="button"
			aria-pressed={value === option.value}
			onclick={() => (value = option.value)}
			class="border-input bg-card aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground focus-visible:outline-ring flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-2"
		>
			{option.value}
			<span class="tabular-nums">{option.count}</span>
		</button>
	{/each}
</div>
