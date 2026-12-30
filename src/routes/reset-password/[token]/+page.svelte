<script lang="ts">
	import PasswordInput from "$lib/components/PasswordInput.svelte";
	import { Label } from "$lib/components/ui/label";
	import { Button } from "$lib/components/ui/button";
	import { PASSWORD_MAX_LENGTH } from "$lib/password-limits";
	import { enhance } from "$app/forms";
	import type { PageData, ActionData } from "./$types";
	import { Loader2 } from "@lucide/svelte";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let submitting = $state(false);
</script>

<svelte:head>
	<title>Set new password — Island Beer Club</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if !data.valid}
	<div class="bg-background flex min-h-screen flex-col items-center justify-center px-4 py-16">
		<div class="bg-card max-w-md rounded-lg border p-8 shadow-sm">
			<h1 class="text-foreground text-xl font-semibold">Link invalid or expired</h1>
			<p class="text-muted-foreground mt-2 text-sm leading-relaxed">
				This password reset link cannot be used. It may have expired or already been used.
			</p>
			<p class="mt-6">
				<a href="/forgot-password" class="text-primary text-sm font-medium hover:underline"
					>Request a new link</a
				>
				<span class="text-muted-foreground text-sm"> · </span>
				<a href="/login" class="text-primary text-sm font-medium hover:underline">Sign in</a>
			</p>
		</div>
	</div>
{:else}
	<div class="bg-background flex flex-col py-8 sm:px-6 sm:py-12 lg:px-8">
		<div class="sm:mx-auto sm:w-full sm:max-w-lg">
			<h2 class="text-foreground text-center text-3xl font-bold tracking-tight">
				Choose a new password
			</h2>
			<p class="text-muted-foreground mt-2 text-center text-sm">
				Enter a new password for your account. You will sign in again after saving.
			</p>
		</div>

		<div class="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
			<div class="bg-card rounded-lg border px-4 py-8 shadow sm:px-8">
				<form
					method="post"
					use:enhance={() => {
						submitting = true;
						return async ({ update }) => {
							try {
								await update({ reset: false });
							} finally {
								submitting = false;
							}
						};
					}}
					class="space-y-5"
				>
					<div>
						<Label for="password" class="mb-2">New password</Label>

						<PasswordInput
							id="password"
							name="password"
							autocomplete="new-password"
							required
							minlength={6}
							maxlength={PASSWORD_MAX_LENGTH}
						/>
					</div>

					<div>
						<Label for="confirmPassword" class="mb-2">Confirm new password</Label>

						<PasswordInput
							id="confirmPassword"
							name="confirmPassword"
							autocomplete="new-password"
							required
							minlength={6}
							maxlength={PASSWORD_MAX_LENGTH}
						/>
					</div>

					{#if form?.message}
						<div
							class="border-destructive/20 bg-destructive/10 text-destructive rounded-md border px-4 py-3 text-base font-semibold"
						>
							{form.message}
						</div>
					{/if}

					<Button type="submit" size="lg" class="w-full" disabled={submitting}>
						{#if submitting}
							<Loader2 class="size-4 animate-spin" aria-hidden="true" />
							Saving…
						{:else}
							Update password
						{/if}
					</Button>
				</form>

				<p class="text-muted-foreground mt-6 text-center text-sm">
					<a href="/login" class="text-primary font-medium hover:underline">Back to sign in</a>
				</p>
			</div>
		</div>
	</div>
{/if}
