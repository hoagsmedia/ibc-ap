<script lang="ts">
	import { page } from "$app/state";
	import { Button } from "$lib/components/ui/button";
	import SiteError from "../+error.svelte";
</script>

{#if page.status === 404}
	<!-- Outside local development the shop does not exist, so say nothing about it. -->
	<SiteError />
{:else}
	<div class="py-16">
		<h1 class="text-3xl font-bold">The shop didn't load</h1>
		<p class="text-muted-foreground mt-2 max-w-prose">
			We couldn't get the merchandise or stock counts. Try again in a minute.
		</p>
		<div class="mt-6 flex flex-wrap gap-3">
			<Button size="lg" onclick={() => location.reload()}>Try again</Button>
			<Button size="lg" variant="outline" href="/">Back to home</Button>
		</div>
	</div>
{/if}
