<script lang="ts">
	import type { PageData } from "./$types";
	import { Field, Control, Label, FieldErrors } from "formsnap";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Textarea } from "$lib/components/ui/textarea";
	import { toast } from "svelte-sonner";
	import { zodClient } from "sveltekit-superforms/adapters";
	import { superForm } from "sveltekit-superforms";
	import { CONTACT_HONEYPOT_FIELD, CONTACT_LOADED_AT_FIELD } from "$lib/contact-honeypot";
	import { onMount, untrack } from "svelte";
	import { fromAction } from "svelte/attachments";
	import MemberHubPageHeader from "$lib/components/MemberHubPageHeader.svelte";
	import Send from "@lucide/svelte/icons/send";
	import { contactSchema } from "./contact-schema";

	let { data }: { data: PageData } = $props();

	let formLoadedAtMs = $state(Date.now());

	onMount(() => {
		formLoadedAtMs = Date.now();
	});

	// superForm owns the form state after initialisation; it reads the server data only once.
	const form = superForm(
		untrack(() => data.form),
		{
			validators: zodClient(contactSchema),
			resetForm: true,
			onUpdated: ({ form: f }) => {
				if (!f.message) return;
				if (f.message.startsWith("Thank you")) {
					formLoadedAtMs = Date.now();
					toast.success(f.message);
				} else {
					toast.error(f.message);
				}
			},
			onError: ({ result }) => {
				toast.error(result.error?.message ?? "Something went wrong. Please try again.");
			}
		}
	);

	const { form: formData, enhance } = form;
</script>

<svelte:head>
	<title>Contact the club | Island Beer Club</title>
</svelte:head>

<div class="mx-auto w-full max-w-2xl space-y-6">
	<MemberHubPageHeader
		title="Contact the club"
		description="Send a note to the club. We’ll reply to your email."
	/>

	<Card.Root>
		<Card.Content>
			<form
				method="POST"
				{@attach fromAction(enhance)}
				class="relative space-y-6"
				autocomplete="off"
			>
				<input type="hidden" name={CONTACT_LOADED_AT_FIELD} value={formLoadedAtMs} />
				<!-- Honeypot: leave empty. readonly + off-screen reduces autofill. -->
				<div
					class="pointer-events-none absolute -left-[10000px] h-px w-px overflow-hidden opacity-0"
					aria-hidden="true"
				>
					<input
						type="text"
						name={CONTACT_HONEYPOT_FIELD}
						value=""
						tabindex={-1}
						autocomplete="off"
						readonly
						data-1p-ignore
						data-lpignore="true"
					/>
				</div>

				<Field {form} name="name">
					<Control>
						{#snippet children({ props })}
							<Label class="mb-2 block text-base font-semibold">Your name</Label>
							<Input {...props} bind:value={$formData.name} autocomplete="name" />
						{/snippet}
					</Control>
					<FieldErrors class="text-destructive mt-2 text-base font-semibold" />
				</Field>

				<Field {form} name="email">
					<Control>
						{#snippet children({ props })}
							<Label class="mb-2 block text-base font-semibold">Your email</Label>
							<Input {...props} type="email" bind:value={$formData.email} autocomplete="email" />
						{/snippet}
					</Control>
					<FieldErrors class="text-destructive mt-2 text-base font-semibold" />
				</Field>

				<Field {form} name="message">
					<Control>
						{#snippet children({ props })}
							<Label class="mb-2 block text-base font-semibold">Your message</Label>
							<Textarea {...props} bind:value={$formData.message} rows={5} class="min-h-40" />
						{/snippet}
					</Control>
					<FieldErrors class="text-destructive mt-2 text-base font-semibold" />
				</Field>

				<Button type="submit" size="lg" class="w-full gap-2">
					<Send class="size-4" />
					Send message
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
