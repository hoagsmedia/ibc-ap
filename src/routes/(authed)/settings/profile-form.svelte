<script lang="ts">
	import * as Form from "$lib/components/ui/form";
	import * as Card from "$lib/components/ui/card";
	import Input from "$lib/components/ui/input/input.svelte";
	import { Textarea } from "$lib/components/ui/textarea";
	import { profileSchema, type ProfileSchema } from "./settings-schema";
	import { superForm, type Infer, type SuperValidated } from "sveltekit-superforms";
	import { zodClient } from "sveltekit-superforms/adapters";
	import { toast } from "svelte-sonner";
	import { formatMsdDate, formatMembershipTenureHuman } from "$lib/membership-tenure";

	let {
		data
	}: {
		data: {
			form: SuperValidated<Infer<ProfileSchema>>;
			user: {
				email?: string | null;
				username?: string | null;
				role: string;
				msd?: Date | string | null;
				sponsor?: string | null;
			};
		};
	} = $props();

	const msdDisplay = $derived(formatMsdDate(data.user.msd));
	const tenureLine = $derived(formatMembershipTenureHuman(data.user.msd));

	const form = superForm(data.form, {
		validators: zodClient(profileSchema),
		resetForm: false,
		onUpdated: ({ form: f }) => {
			if (f.message) {
				const isError = f.message.includes("Failed to update");
				if (isError) toast.error(f.message);
				else toast.success(f.message);
			}
		},
		onError: ({ result }) => {
			if (result.error?.message) {
				toast.error(result.error.message);
			} else {
				toast.error("An error occurred while updating your profile");
			}
		}
	});

	const { form: formData, enhance, submitting } = form;
</script>

<Card.Root class="ibc-hub-surface bg-card/50 dark:bg-card/35 rounded-lg shadow-sm">
	<Card.Header class="text-card-foreground text-xl font-semibold">About you</Card.Header>
	<Card.Content>
		<form method="POST" action="?/updateProfile" use:enhance class="space-y-6">
			<Form.Field {form} name="name">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Name</Form.Label>
						<Input {...props} bind:value={$formData.name} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<Form.Field {form} name="phone">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Phone</Form.Label>
						<Input {...props} type="tel" bind:value={$formData.phone} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<Form.Field {form} name="address">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Address</Form.Label>
						<Input {...props} bind:value={$formData.address} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<Form.Field {form} name="bio">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Bio</Form.Label>
						<Textarea
							{...props}
							bind:value={$formData.bio}
							disabled={$submitting}
							rows={6}
							class="[field-sizing:fixed] h-48 min-h-0 overflow-y-auto"
						/>
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<Form.Field {form} name="hobbies">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Hobbies</Form.Label>
						<Input {...props} bind:value={$formData.hobbies} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<Form.Field {form} name="likes">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Likes</Form.Label>
						<Input {...props} bind:value={$formData.likes} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>

			<div>
				<label for="username" class="text-card-foreground mb-2 block text-base font-semibold"
					>Username</label
				>
				<Input
					id="username"
					value={data.user.username ?? ""}
					disabled
					class="bg-muted text-muted-foreground"
				/>
				<p class="text-muted-foreground mt-2 text-sm">Your username can’t be changed.</p>
			</div>

			<div>
				<label for="email" class="text-card-foreground mb-2 block text-base font-semibold"
					>Email</label
				>
				<Input
					id="email"
					value={data.user.email ?? ""}
					disabled
					class="bg-muted text-muted-foreground"
				/>
				<p class="text-muted-foreground mt-2 text-sm">Ask an admin to change your email.</p>
			</div>

			<div>
				<label for="role" class="text-card-foreground mb-2 block text-base font-semibold"
					>Role</label
				>
				<Input
					id="role"
					value={data.user.role}
					disabled
					class="bg-muted text-muted-foreground capitalize"
				/>
			</div>

			{#if msdDisplay}
				<div>
					<label for="msd" class="text-card-foreground mb-2 block text-base font-semibold"
						>Member since</label
					>
					<Input id="msd" value={msdDisplay} disabled class="bg-muted text-muted-foreground" />
					{#if tenureLine}
						<p class="text-muted-foreground mt-2 text-sm leading-relaxed">{tenureLine}</p>
					{/if}
					<p class="text-muted-foreground mt-2 text-sm">Set by the club.</p>
				</div>
			{/if}

			<div>
				<label for="sponsor" class="text-card-foreground mb-2 block text-base font-semibold"
					>Sponsor</label
				>
				<Input
					id="sponsor"
					value={data.user.sponsor?.trim() ? data.user.sponsor : "—"}
					disabled
					class="bg-muted text-muted-foreground"
				/>
				<p class="text-muted-foreground mt-2 text-sm">Ask an admin to change this.</p>
			</div>

			<div>
				<Form.Button size="lg" class="w-full" disabled={$submitting}>
					{$submitting ? "Saving…" : "Save profile"}
				</Form.Button>
			</div>
		</form>
	</Card.Content>
</Card.Root>
