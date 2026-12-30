<script lang="ts">
	import { enhance } from "$app/forms";
	import { page } from "$app/state";
	import * as Alert from "$lib/components/ui/alert/index.js";
	import { Button } from "$lib/components/ui/button/index.js";

	/** The page using this needs a `rebuildPublicPage` action for the retry button. */
	let { form, class: className }: { form: object | null; class?: string } = $props();

	// Set by an action, or passed along when a create or edit page redirects back.
	const status = $derived(
		form && "publicPage" in form ? form.publicPage : page.url.searchParams.get("publicPage")
	);
</script>

{#if status === "updating"}
	<Alert.Root class={className}>
		<Alert.Title>Saved</Alert.Title>
		<Alert.Description>The public page will update in a few minutes.</Alert.Description>
	</Alert.Root>
{:else if status === "failed"}
	<Alert.Root variant="destructive" class={className}>
		<Alert.Title>Saved, but the public page wasn't updated</Alert.Title>
		<Alert.Description>
			<p>Visitors still see the old version.</p>
			<form method="POST" action="?/rebuildPublicPage" class="mt-2" use:enhance>
				<Button type="submit" variant="outline" size="sm">Try again</Button>
			</form>
		</Alert.Description>
	</Alert.Root>
{/if}
