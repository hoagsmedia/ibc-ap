<script lang="ts">
	import PasswordInput from "$lib/components/PasswordInput.svelte";
	import { enhance } from "$app/forms";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import { Textarea } from "$lib/components/ui/textarea";
	import {
		Card,
		CardContent,
		CardDescription,
		CardHeader,
		CardTitle
	} from "$lib/components/ui/card";
	import { UserPlus } from "@lucide/svelte";

	let { data, form } = $props();

	let loading = $state(false);
</script>

<svelte:head>
	<title>Join IBC - Sign Up</title>
</svelte:head>

<div class="flex justify-center py-6 sm:p-4">
	<div class="w-full max-w-2xl">
		<Card class="border-border shadow-lg">
			<CardHeader class="space-y-2 text-center">
				<div class="bg-primary mx-auto mb-4 flex size-12 items-center justify-center rounded-full">
					<UserPlus class="text-primary-foreground size-6" />
				</div>
				<CardTitle class="text-foreground text-2xl font-bold">Join Island Beer Club</CardTitle>
				<CardDescription class="text-muted-foreground">
					{data.sponsorName === "Unknown" ? "You’re invited!" : `${data.sponsorName} invited you.`} Fill
					this in to create your account.
				</CardDescription>
			</CardHeader>

			<CardContent>
				{#if form?.message}
					<div class="border-destructive bg-destructive/10 mb-6 rounded-md border p-4">
						<p class="text-destructive text-base font-semibold">{form.message}</p>
					</div>
				{/if}

				<form
					method="POST"
					action="?/register"
					use:enhance={() => {
						loading = true;
						return async ({ update }) => {
							loading = false;
							await update();
						};
					}}
					class="space-y-6"
				>
					<div class="space-y-2">
						<Label for="name">Full name</Label>
						<Input id="name" name="name" type="text" required disabled={loading} />
					</div>

					<div class="space-y-2">
						<Label for="email">Email</Label>
						<Input id="email" name="email" type="email" required disabled={loading} />
					</div>

					<div class="space-y-2">
						<Label for="password">Password</Label>

						<PasswordInput
							id="password"
							name="password"
							autocomplete="new-password"
							required
							disabled={loading}
						/>
						<p class="text-muted-foreground text-sm">At least 8 characters</p>
					</div>

					<div class="space-y-2">
						<Label for="confirmPassword">Password again</Label>

						<PasswordInput
							id="confirmPassword"
							name="confirmPassword"
							autocomplete="new-password"
							required
							disabled={loading}
						/>
					</div>
					<div class="space-y-2">
						<Label for="phone">Phone (optional)</Label>
						<Input id="phone" name="phone" type="tel" disabled={loading} />
						<p class="text-muted-foreground text-sm">Only admins can see this.</p>
					</div>
					<div class="space-y-2">
						<Label for="address">Mailing address (optional)</Label>
						<Input id="address" name="address" type="text" disabled={loading} />
						<p class="text-muted-foreground text-sm">Only admins can see this.</p>
					</div>

					<div class="space-y-2">
						<Label for="bio">About you (optional)</Label>
						<Textarea id="bio" name="bio" rows={4} disabled={loading} />
					</div>

					<div class="space-y-2">
						<Label for="hobbies">Hobbies (optional)</Label>
						<Input id="hobbies" name="hobbies" type="text" disabled={loading} />
					</div>

					<div class="space-y-2">
						<Label for="likes">Things you like (optional)</Label>
						<Input id="likes" name="likes" type="text" disabled={loading} />
					</div>

					<Button type="submit" size="lg" disabled={loading} class="w-full">
						{#if loading}
							<div
								class="border-primary-foreground mr-2 size-4 animate-spin rounded-full border-2 border-t-transparent"
							></div>
						{/if}
						Create account
					</Button>
				</form>

				<div class="mt-6 text-center">
					<p class="text-muted-foreground text-sm">
						Already have an account?
						<a href="/login" class="text-primary hover:text-primary/80 font-medium">
							Sign in here
						</a>
					</p>
				</div>
			</CardContent>
		</Card>
	</div>
</div>
