<script lang="ts">
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import { Button } from "$lib/components/ui/button";
	import { enhance } from "$app/forms";
	import type { ActionData } from "./$types";
	import { Loader2 } from "@lucide/svelte";

	let { form }: { form: ActionData } = $props();

	let submitting = $state(false);
</script>

<svelte:head>
	<title>Forgot password — Island Beer Club</title>
	<meta name="description" content="Request a link to reset your Island Beer Club password." />
</svelte:head>

<div class="bg-background flex flex-col py-8 sm:px-6 sm:py-12 lg:px-8">
	<div class="sm:mx-auto sm:w-full sm:max-w-lg">
		<h2 class="text-foreground text-center text-3xl font-bold tracking-tight">Forgot password</h2>
		<p class="text-muted-foreground mt-2 text-center text-sm">
			Enter the email on your account. If we find a match, we will send a one-time reset link (valid
			for one hour).
		</p>
	</div>

	<div class="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
		<div class="bg-card rounded-lg border px-4 py-8 shadow sm:px-8">
			{#if form?.sent}
				<div
					class="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
				>
					{form.message}
				</div>
				<p class="text-muted-foreground mt-6 text-center text-sm">
					<a href="/login" class="text-primary font-medium hover:underline">Back to sign in</a>
				</p>
			{:else}
				<form
					method="post"
					use:enhance={() => {
						submitting = true;
						return async ({ update }) => {
							try {
								await update();
							} finally {
								submitting = false;
							}
						};
					}}
					class="space-y-6"
				>
					<div>
						<Label for="email" class="mb-2">Email</Label>

						<Input id="email" name="email" type="email" autocomplete="email" required />
						{#if form?.emailError}
							<p class="text-destructive mt-1 text-sm">{form.emailError}</p>
						{/if}
					</div>

					<Button type="submit" size="lg" class="w-full" disabled={submitting}>
						{#if submitting}
							<Loader2 class="size-4 animate-spin" aria-hidden="true" />
							Sending…
						{:else}
							Send reset link
						{/if}
					</Button>
				</form>

				<p class="text-muted-foreground mt-6 text-center text-sm">
					<a href="/login" class="text-primary font-medium hover:underline">Back to sign in</a>
				</p>
			{/if}
		</div>
	</div>
</div>
