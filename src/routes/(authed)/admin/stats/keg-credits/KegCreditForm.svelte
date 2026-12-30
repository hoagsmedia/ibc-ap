<script lang="ts">
	import { untrack } from "svelte";
	import { superForm, type Infer, type SuperValidated } from "sveltekit-superforms";
	import { zodClient } from "sveltekit-superforms/adapters";
	import { kegCreditsFormSchema } from "$lib/keg-credits-form-schema.js";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Checkbox } from "$lib/components/ui/checkbox/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import { ArrowLeft } from "@lucide/svelte";

	type Props = { title: string; form: SuperValidated<Infer<typeof kegCreditsFormSchema>> };
	const { title, form: initial }: Props = $props();

	const { form, errors, enhance, submitting } = superForm(
		untrack(() => initial),
		{ validators: zodClient(kegCreditsFormSchema) }
	);
</script>

<svelte:head>
	<title>{title} | IBC Admin</title>
</svelte:head>

<div class="mx-auto w-full max-w-xl min-w-0">
	<HubBackLink href="/admin/stats/keg-credits" size="sm" class="mb-4 gap-2">
		<ArrowLeft class="size-4" />
		Back to keg credits
	</HubBackLink>
	<h1 class="mb-6 text-3xl font-bold">{title}</h1>
	<Card.Root>
		<Card.Content>
			<form method="POST" use:enhance class="space-y-6">
				<div class="space-y-2">
					<Label for="member_label">Member name</Label>
					<Input
						id="member_label"
						name="member_label"
						bind:value={$form.member_label}
						aria-invalid={$errors.member_label ? "true" : undefined}
					/>
					{#if $errors.member_label}
						<p class="text-destructive text-base font-semibold">Please enter a name.</p>
					{/if}
				</div>
				<div class="space-y-2">
					<Label for="member_number">Member number (optional)</Label>
					<Input
						id="member_number"
						name="member_number"
						type="number"
						min="1"
						step="1"
						bind:value={$form.member_number}
						aria-invalid={$errors.member_number ? "true" : undefined}
					/>
					{#if $errors.member_number}
						<p class="text-destructive text-base font-semibold">{$errors.member_number}</p>
					{/if}
				</div>
				<div class="space-y-2">
					<Label for="credits">Keg credits</Label>
					<Input
						id="credits"
						name="credits"
						type="number"
						step="any"
						bind:value={$form.credits}
						aria-invalid={$errors.credits ? "true" : undefined}
					/>
					{#if $errors.credits}
						<p class="text-destructive text-base font-semibold">{$errors.credits}</p>
					{/if}
				</div>
				<div class="space-y-2">
					<Label for="sort_order">Place in line</Label>
					<Input
						id="sort_order"
						name="sort_order"
						type="number"
						bind:value={$form.sort_order}
						aria-describedby="sort_order-help"
						aria-invalid={$errors.sort_order ? "true" : undefined}
					/>
					<p id="sort_order-help" class="text-muted-foreground text-sm">
						1 is at the top of the list, next to buy a keg.
					</p>
					{#if $errors.sort_order}
						<p class="text-destructive text-base font-semibold">{$errors.sort_order}</p>
					{/if}
				</div>
				<div class="flex min-h-11 items-center gap-3">
					<Checkbox id="is_cik" name="is_cik" bind:checked={$form.is_cik} />
					<Label for="is_cik" class="min-h-11">Credits in kind (CIK)</Label>
				</div>
				<Button type="submit" size="lg" disabled={$submitting} class="w-full">
					{$submitting ? "Saving…" : "Save"}
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
