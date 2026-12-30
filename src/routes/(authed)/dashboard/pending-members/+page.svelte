<script lang="ts">
	import type { PageData } from "./$types";
	import { enhance } from "$app/forms";
	import { goto, invalidateAll } from "$app/navigation";
	import * as Card from "$lib/components/ui/card";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import DatePickerField from "$lib/components/DatePickerField.svelte";
	import { UserPlusIcon, UserCogIcon, CheckIcon, ArrowLeftIcon } from "@lucide/svelte/icons";
	import { toastAdminActionFailure } from "$lib/admin-action-toast";
	import { formatDate } from "$lib/utils";
	import { toast } from "svelte-sonner";

	let { data, form }: { data: PageData; form: import("./$types").ActionData } = $props();
</script>

<svelte:head>
	<title>Prospects | Island Beer Club</title>
	<meta name="description" content="Manage Prospects who passed the test" />
</svelte:head>

<div class="w-full min-w-0 overflow-x-hidden">
	<Card.Root class="ibc-hub-surface bg-card/50 dark:bg-card/35">
		<Card.Header>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<Card.Title
					class="flex min-w-0 items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl"
				>
					<UserPlusIcon class="size-6 shrink-0 sm:size-7" />
					Prospects
				</Card.Title>
				<HubBackLink href="/dashboard" size="sm" class="shrink-0 gap-2">
					<ArrowLeftIcon class="size-4" />
					Back to dashboard
				</HubBackLink>
			</div>
			<Card.Description>
				These people passed the test. Give each one a member number to make them a member.
			</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if data.pendingMembers.length === 0}
				<p class="text-muted-foreground py-8 text-center text-sm">
					No Prospects waiting. When someone signs up and passes the test, they’ll appear here.
				</p>
			{:else}
				{#if form?.success}
					<p
						class="bg-muted text-muted-foreground mb-4 flex items-center gap-2 rounded-md px-3 py-2 text-sm"
					>
						<CheckIcon class="size-4" />
						{form.message}
					</p>
				{:else if form?.message}
					<p class="bg-destructive/10 text-destructive mb-4 rounded-md px-3 py-2 text-sm">
						{form.message}
					</p>
				{/if}
				<ul class="space-y-4">
					{#each data.pendingMembers as pending (pending.id)}
						<li
							id="prospect-{pending.id}"
							class="flex scroll-mt-24 flex-col gap-5 rounded-lg border p-4 sm:p-5"
						>
							<a
								href="/members/{pending.id}/edit"
								class="text-primary hover:bg-muted/50 relative z-0 flex min-w-0 flex-1 items-start gap-3 rounded transition-colors sm:items-center"
							>
								<div
									class="bg-muted flex size-10 shrink-0 items-center justify-center rounded-full"
								>
									<UserCogIcon class="text-muted-foreground size-5" />
								</div>
								<div class="flex min-w-0 flex-1 flex-col gap-0.5">
									<span class="text-lg font-semibold break-words">{pending.name}</span>
									{#if pending.email}
										<span class="text-muted-foreground min-w-0 text-base break-all"
											>{pending.email}</span
										>
									{/if}
									<span class="text-muted-foreground text-base">
										Passed the test {formatDate(pending.test_passed)}
									</span>
								</div>
							</a>
							<form
								method="post"
								action="?/assignMember"
								use:enhance={() => {
									return async ({ result, update }) => {
										await update();
										if (
											result.type === "success" &&
											result.data &&
											"success" in result.data &&
											result.data.success
										) {
											const data = result.data as {
												message?: string;
												memberId?: string;
											};
											const msg = data.message ?? "Member assigned";
											const memberId = data.memberId;
											toast.success(msg, {
												duration: 12_000,
												action: memberId
													? {
															label: "View profile",
															onClick: () => {
																void goto(`/members/${memberId}`);
															}
														}
													: undefined
											});
											await invalidateAll();
										} else if (result.type === "failure") {
											toastAdminActionFailure(result.data, "Could not assign member number.");
										}
									};
								}}
								class="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-end"
							>
								<input type="hidden" name="userId" value={pending.id} />
								<div class="space-y-2">
									<Label for="mbr-{pending.id}">Member number</Label>
									<Input
										id="mbr-{pending.id}"
										name="mbr"
										type="number"
										min="1"
										step="0.1"
										required
									/>
								</div>
								<div class="min-w-0 space-y-2">
									<Label for="rungInDate-{pending.id}">Date rung in</Label>
									<DatePickerField id="rungInDate-{pending.id}" name="rungInDate" value="" />
								</div>
								<Button type="submit">Make a member</Button>
							</form>
						</li>
					{/each}
				</ul>
				<p class="text-muted-foreground mt-4 text-sm">
					Tap a name to see or change the rest of their profile.
				</p>
			{/if}
		</Card.Content>
	</Card.Root>
</div>
