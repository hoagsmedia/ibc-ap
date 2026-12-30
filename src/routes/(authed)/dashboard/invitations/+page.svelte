<script lang="ts">
	import type { PageData } from "./$types";
	import { enhance } from "$app/forms";
	import * as Card from "$lib/components/ui/card";
	import MemberHubPageHeader from "$lib/components/MemberHubPageHeader.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import InvitationProgressBadge from "$lib/components/dashboard/InvitationProgressBadge.svelte";
	import { formatDateTime } from "$lib/utils";
	import { CheckIcon, ClockIcon, CopyIcon, Trash2Icon } from "@lucide/svelte/icons";
	import { toast } from "svelte-sonner";

	let { data }: { data: PageData } = $props();

	const rowClass =
		"flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-left";

	async function copyInviteLink(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			toast.success("Invite link copied");
		} catch {
			toast.error("Could not copy link");
		}
	}

	function submitExpiredDelete(token: string) {
		if (typeof document === "undefined") return;
		const form = document.getElementById(`delete-expired-${token}`) as HTMLFormElement | null;
		form?.requestSubmit();
	}

	type InvitationRow = PageData["invitations"][number];

	/**
	 * Single status badge per row.
	 * Expired (delete) only when the window passed and nobody joined via this token (`used_by_id`).
	 */
	function inviteRowKind(
		invitation: InvitationRow,
		isExpired: boolean
	): "active" | "used" | "expired" | "inactive" {
		switch (true) {
			case Boolean(invitation.used_by_id):
				return "used";
			case !invitation.used_at && !isExpired:
				return "active";
			case isExpired && !invitation.used_by_id:
				return "expired";
			default:
				return "inactive";
		}
	}
</script>

{#snippet details(invitation: InvitationRow)}
	<div class="min-w-0 flex-1 basis-48">
		<p class="flex flex-wrap items-center gap-2 text-base font-semibold">
			<span class="break-words">{invitation.invite_name?.trim() || "No name"}</span>
			{#if invitation.used_by_id}
				<InvitationProgressBadge
					usedById={invitation.used_by_id}
					redeemerMbr={invitation.redeemerMbr}
					prospectMeetingCount={invitation.prospectMeetingCount}
				/>
			{/if}
		</p>
		<p class="text-muted-foreground text-sm">Made {formatDateTime(invitation.created_at)}</p>
	</div>
{/snippet}

<svelte:head>
	<title>Your invitations | Island Beer Club</title>
	<meta name="description" content="All invitation links you have created" />
</svelte:head>

<div class="mx-auto w-full max-w-5xl min-w-0">
	<MemberHubPageHeader
		title="Invitation links"
		description="Links you made for new people, newest first. Tap one to copy it."
	/>

	<Card.Root class="ibc-hub-surface bg-card/50 dark:bg-card/35">
		<Card.Content class="pt-6">
			{#if data.invitations.length === 0}
				<p class="text-muted-foreground py-8 text-center text-sm">
					You haven’t made any invitation links yet.
				</p>
			{:else}
				<ul class="flex flex-col overflow-hidden rounded-lg border" role="list">
					{#each data.invitations as invitation (invitation.token)}
						{@const inviteUrl = `${data.baseUrl}/invite/${invitation.token}`}
						{@const isExpired = Date.now() >= new Date(invitation.expires_at).getTime()}
						{@const rowKind = inviteRowKind(invitation, isExpired)}
						<li class="border-border/60 list-none border-b p-0 last:border-b-0">
							{#if rowKind === "active"}
								<button
									type="button"
									class="hover:bg-muted/40 focus-visible:ring-ring outline-none focus-visible:ring-2 {rowClass}"
									aria-label="Copy invite link for {invitation.invite_name?.trim() ||
										'this invite'}"
									onclick={() => copyInviteLink(inviteUrl)}
								>
									{@render details(invitation)}
									<div class="shrink-0">
										<Badge>
											<CopyIcon class="mr-1 size-3" />
											Copy link
										</Badge>
									</div>
								</button>
							{:else if rowKind === "used"}
								<a
									href={`/members/${invitation.used_by_id}?back=invitations`}
									class="hover:bg-muted/40 focus-visible:ring-ring outline-none focus-visible:ring-2 {rowClass}"
									aria-label="View profile for {invitation.invite_name?.trim() || 'used invite'}"
								>
									{@render details(invitation)}
									<div class="shrink-0">
										<Badge variant="secondary">
											<CheckIcon class="mr-1 size-3" />
											Used
										</Badge>
									</div>
								</a>
							{:else if rowKind === "inactive"}
								<div class={rowClass}>
									{@render details(invitation)}
									<div class="shrink-0">
										<Badge variant="outline">Unavailable</Badge>
									</div>
								</div>
							{:else}
								<div class={rowClass}>
									{@render details(invitation)}
									<div class="shrink-0">
										<DropdownMenu.Root>
											<DropdownMenu.Trigger class="inline-flex min-h-11 items-center">
												<Badge variant="destructive" class="cursor-pointer">
													<ClockIcon class="mr-1 size-3" />
													Expired
												</Badge>
											</DropdownMenu.Trigger>
											<DropdownMenu.Content align="start" side="bottom">
												<DropdownMenu.Item
													variant="destructive"
													onclick={() => submitExpiredDelete(invitation.token)}
												>
													<Trash2Icon class="size-3.5" />
													Delete invite
												</DropdownMenu.Item>
											</DropdownMenu.Content>
										</DropdownMenu.Root>
										<form
											id={`delete-expired-${invitation.token}`}
											method="POST"
											action="?/deleteExpired"
											use:enhance={() => {
												return async ({ result, update }) => {
													await update();
													if (result.type === "success") {
														toast.success("Expired invite deleted");
													} else if (result.type === "failure") {
														toast.error(
															typeof result.data?.message === "string"
																? result.data.message
																: "Could not delete expired invite"
														);
													} else if (result.type === "error") {
														toast.error("Could not delete expired invite");
													}
												};
											}}
											class="hidden"
										>
											<input type="hidden" name="token" value={invitation.token} />
										</form>
									</div>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</Card.Content>
	</Card.Root>
</div>
