<script lang="ts" module>
	import { z } from "zod";

	const schema = z.object({
		keg_number: z.coerce.number().int().positive(),
		beer_name: z.string().optional(),
		purchased_on: z.string().optional(),
		delivered_on: z.string().optional(),
		finished_on: z.string().optional(),
		gallons: z.coerce.number().positive()
	});
</script>

<script lang="ts">
	import { untrack } from "svelte";
	import { superForm, type Infer, type SuperValidated } from "sveltekit-superforms";
	import { zodClient } from "sveltekit-superforms/adapters";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import { ArrowLeft } from "@lucide/svelte";

	type Props = { title: string; form: SuperValidated<Infer<typeof schema>> };
	const { title, form: initial }: Props = $props();

	const { form, errors, enhance, submitting } = superForm(
		untrack(() => initial),
		{ validators: zodClient(schema) }
	);
</script>

<svelte:head>
	<title>{title} | IBC Admin</title>
</svelte:head>

<div class="mx-auto w-full max-w-xl min-w-0">
	<HubBackLink href="/admin/stats/beer-consumed" size="sm" class="mb-4 gap-2">
		<ArrowLeft class="size-4" />
		Back to kegs
	</HubBackLink>
	<h1 class="mb-6 text-3xl font-bold">{title}</h1>
	<Card.Root>
		<Card.Content>
			<form method="POST" use:enhance class="space-y-6">
				<div class="space-y-2">
					<Label for="keg_number">Keg number</Label>
					<Input
						id="keg_number"
						name="keg_number"
						type="number"
						bind:value={$form.keg_number}
						aria-invalid={$errors.keg_number ? "true" : undefined}
					/>
					{#if $errors.keg_number}
						<p class="text-destructive text-base font-semibold">{$errors.keg_number}</p>
					{/if}
				</div>
				<div class="space-y-2">
					<Label for="gallons">Gallons</Label>
					<Input
						id="gallons"
						name="gallons"
						type="number"
						step="any"
						bind:value={$form.gallons}
						aria-invalid={$errors.gallons ? "true" : undefined}
					/>
					{#if $errors.gallons}
						<p class="text-destructive text-base font-semibold">{$errors.gallons}</p>
					{/if}
				</div>
				<div class="space-y-2">
					<Label for="beer_name">Beer name (optional)</Label>
					<Input id="beer_name" name="beer_name" bind:value={$form.beer_name} />
				</div>
				<div class="space-y-2">
					<Label for="purchased_on">Date bought (optional)</Label>
					<Input
						id="purchased_on"
						name="purchased_on"
						type="date"
						bind:value={$form.purchased_on}
					/>
				</div>
				<div class="space-y-2">
					<Label for="delivered_on">Date delivered (optional)</Label>
					<Input
						id="delivered_on"
						name="delivered_on"
						type="date"
						bind:value={$form.delivered_on}
					/>
				</div>
				<div class="space-y-2">
					<Label for="finished_on">Date finished (optional)</Label>
					<Input id="finished_on" name="finished_on" type="date" bind:value={$form.finished_on} />
				</div>
				<Button type="submit" size="lg" disabled={$submitting} class="w-full">
					{$submitting ? "Saving…" : "Save"}
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
