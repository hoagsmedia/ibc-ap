<script lang="ts">
	import type { Snippet } from "svelte";
	import Check from "@lucide/svelte/icons/check";
	import Info from "@lucide/svelte/icons/info";
	import TriangleAlert from "@lucide/svelte/icons/triangle-alert";

	let {
		tone,
		class: className = "",
		children
	}: { tone: "success" | "error" | "info"; class?: string; children: Snippet } = $props();
	const styles = {
		success: "border-green-700/40 bg-green-600/10",
		error: "border-destructive/50 bg-destructive/10",
		info: "border-border bg-card"
	};
	const Icon = $derived({ success: Check, error: TriangleAlert, info: Info }[tone]);
</script>

<div
	role={tone === "error" ? "alert" : "status"}
	class="flex gap-3 rounded-lg border p-3 text-sm {styles[tone]} {className}"
>
	<Icon class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
	<p class="min-w-0">{@render children()}</p>
</div>
