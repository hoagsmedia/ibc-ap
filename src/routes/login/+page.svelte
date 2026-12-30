<script lang="ts">
	import PasswordInput from "$lib/components/PasswordInput.svelte";
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import { Button } from "$lib/components/ui/button";
	import { enhance } from "$app/forms";
	import type { ActionData, PageData } from "./$types";
	import { Loader2 } from "@lucide/svelte";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let submitting = $state(false);
</script>

<svelte:head>
	<title>Login | Island Beer Club</title>
	<meta name="description" content="Sign in to your Island Beer Club account" />
</svelte:head>

<div class="bg-background flex flex-col py-8 sm:px-6 sm:py-12 lg:px-8">
	<div class="sm:mx-auto sm:w-full sm:max-w-lg">
		<h2 class="text-foreground mt-6 text-center text-3xl font-extrabold">Island Beer Club</h2>
		<p class="text-muted-foreground mt-2 text-center text-sm">Sign in to your account</p>

		{#if data.memberRolloutActivated}
			<div class="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4">
				<div class="text-center">
					<p class="text-sm font-medium text-emerald-700 dark:text-emerald-300">
						Member website access activated. Sign in with your new password.
					</p>
				</div>
			</div>
		{:else if data.registered}
			<div class="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4">
				<div class="text-center">
					<p class="text-sm font-medium text-emerald-700 dark:text-emerald-300">
						Account created. Please sign in to continue.
					</p>
					<p class="text-muted-foreground mt-1 text-xs">
						Use the email and password you just created.
					</p>
				</div>
			</div>
		{/if}

		{#if data.passwordResetDone}
			<div class="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4">
				<div class="text-center">
					<p class="text-sm font-medium text-emerald-700 dark:text-emerald-300">
						Your password was updated.
					</p>
					<p class="text-muted-foreground mt-1 text-xs">Sign in with your new password.</p>
				</div>
			</div>
		{/if}

		<div class="bg-accent mt-4 rounded-md p-4">
			<div class="text-center">
				<p class="text-accent-foreground text-sm">
					<strong>Members:</strong> Sign in with your email or username and password.
				</p>
			</div>
		</div>
	</div>

	<div class="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
		<div class="bg-card rounded-lg border px-4 py-8 shadow sm:px-8">
			<form
				method="post"
				action="?/login"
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
					<Label for="email" class="mb-2">Email or username</Label>

					<Input
						id="email"
						name="email"
						type="text"
						autocomplete="username"
						value={data.email}
						required
					/>
				</div>

				<div>
					<Label for="password" class="mb-2">Password</Label>

					<PasswordInput id="password" name="password" autocomplete="current-password" required />
				</div>

				<div>
					<Button
						type="submit"
						size="lg"
						class="w-full"
						disabled={submitting}
						aria-busy={submitting}
					>
						{#if submitting}
							<Loader2 class="size-4 shrink-0 animate-spin" aria-hidden="true" />
							<span>Signing in…</span>
						{:else}
							<span>Sign in</span>
						{/if}
					</Button>
				</div>

				<p class="text-center text-sm">
					<a href="/forgot-password" class="text-primary hover:text-primary/80 font-medium"
						>Forgot password?</a
					>
				</p>
			</form>

			{#if form?.message}
				<div
					class="border-destructive/20 bg-destructive/10 text-destructive relative mt-4 rounded border px-4 py-3"
				>
					{form.message}
				</div>
			{/if}

			<div class="mt-6 text-center">
				<a href="/" class="text-primary hover:text-primary/80"> ← Back to Home </a>
			</div>
		</div>
	</div>
</div>
