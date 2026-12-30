<script lang="ts">
	import * as Form from "$lib/components/ui/form";
	import * as Card from "$lib/components/ui/card";
	import Button from "$lib/components/ui/button/button.svelte";
	import PasswordInput from "$lib/components/PasswordInput.svelte";
	import { updatePasswordSchema, type UpdatePasswordSchema } from "./settings-schema";
	import { superForm, type Infer, type SuperValidated } from "sveltekit-superforms";
	import { zodClient } from "sveltekit-superforms/adapters";
	import { toast } from "svelte-sonner";

	const { data }: { data: { updatePasswordForm: SuperValidated<Infer<UpdatePasswordSchema>> } } =
		$props();

	// Initialize superform
	const form = superForm(data.updatePasswordForm, {
		validators: zodClient(updatePasswordSchema),
		resetForm: false,
		onUpdated: ({ form: f }) => {
			if (f.message) {
				toast.success(f.message);
			}
		},
		onError: ({ result }) => {
			if (result.error?.message) {
				toast.error(result.error.message);
			} else {
				toast.error("An error occurred while updating your password");
			}
		}
	});

	const { form: formData, enhance, submitting } = form;
</script>

<!-- Update Password Section -->
<Card.Root class="ibc-hub-surface bg-card/50 dark:bg-card/35 rounded-lg shadow-sm">
	<Card.Header class="text-card-foreground text-xl font-semibold">Change your password</Card.Header>
	<Card.Content>
		<form method="POST" action="?/updatePassword" use:enhance class="space-y-6">
			<Form.Field {form} name="currentPassword">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>Current password</Form.Label>
						<PasswordInput
							{...props}
							bind:value={$formData.currentPassword}
							disabled={$submitting}
						/>
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>
			<Form.Field {form} name="newPassword">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>New password</Form.Label>
						<PasswordInput {...props} bind:value={$formData.newPassword} disabled={$submitting} />
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>
			<Form.Field {form} name="confirmPassword">
				<Form.Control>
					{#snippet children({ props })}
						<Form.Label>New password again</Form.Label>
						<PasswordInput
							{...props}
							bind:value={$formData.confirmPassword}
							disabled={$submitting}
						/>
					{/snippet}
				</Form.Control>
				<Form.FieldErrors />
			</Form.Field>
			<Button type="submit" disabled={$submitting} size="lg" class="w-full">
				{$submitting ? "Saving…" : "Change password"}
			</Button>
		</form>
	</Card.Content>
</Card.Root>
