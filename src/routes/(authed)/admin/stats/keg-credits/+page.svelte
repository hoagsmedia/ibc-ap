<script lang="ts">
	import { enhance } from "$app/forms";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import * as Table from "$lib/components/ui/table/index.js";
	import { ArrowLeft, Plus, Trash2, Pencil, Loader2 } from "@lucide/svelte";
	import {
		formatKegCreditsForDisplay,
		isJeffWilkensFounderKegCredit
	} from "$lib/stats-keg-credits-display.js";
	import PublicPageNotice from "$lib/components/admin/PublicPageNotice.svelte";
	import type { ActionData, PageData } from "./$types.js";

	const { data, form }: { data: PageData; form: ActionData } = $props();

	let rowToDelete = $state<string | null>(null);
	let deleteLoading = $state(false);

	function pageHref(p: number) {
		return p <= 1 ? "/admin/stats/keg-credits" : `/admin/stats/keg-credits?page=${p}`;
	}
</script>

<svelte:head>
	<title>Keg credits (admin) | IBC</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="min-w-0">
			<h1 class="text-3xl font-bold">Keg credits</h1>
			<p class="text-muted-foreground text-base">
				{data.total} in total · page {data.page} of {data.totalPages}
			</p>
		</div>
		<div class="flex flex-wrap items-center justify-end gap-2">
			<HubBackLink href="/admin/stats" size="sm" class="shrink-0 gap-2">
				<ArrowLeft class="h-4 w-4" />
				Club stats
			</HubBackLink>
			<Button href="/admin/stats/keg-credits/create" class="gap-2">
				<Plus class="h-4 w-4" />
				Add keg credits
			</Button>
		</div>
	</div>

	<PublicPageNotice {form} />

	<div class="ibc-hub-surface overflow-hidden">
		<Table.Root class="border-separate border-spacing-0">
			<Table.Header>
				<Table.Row>
					<Table.Head class="w-12">Place</Table.Head>
					<Table.Head>Member</Table.Head>
					<Table.Head class="hidden text-right xl:table-cell">Member #</Table.Head>
					<Table.Head class="hidden text-right xl:table-cell">Credits</Table.Head>
					<Table.Head class="hidden xl:table-cell">CIK</Table.Head>
					<Table.Head class="text-right">Actions</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each data.rows as row (row.id)}
					<Table.Row class="group">
						<Table.Cell class="tabular-nums">{row.sort_order}</Table.Cell>
						<Table.Cell class="max-w-md text-base font-medium break-words whitespace-normal">
							{row.member_label}
							<span class="text-muted-foreground block text-sm font-normal xl:hidden">
								{formatKegCreditsForDisplay(row)} credits{row.is_cik ? " (CIK)" : ""}
								{#if row.member_number}<br />Member #{row.member_number}{/if}
							</span>
						</Table.Cell>
						<Table.Cell class="text-muted-foreground hidden text-right tabular-nums xl:table-cell">
							{row.member_number ?? "—"}
						</Table.Cell>
						<Table.Cell class="hidden text-right xl:table-cell">
							<span class={isJeffWilkensFounderKegCredit(row) ? "" : "tabular-nums"}
								>{formatKegCreditsForDisplay(row)}</span
							>
						</Table.Cell>
						<Table.Cell class="hidden xl:table-cell">
							{#if row.is_cik}
								<Badge variant="secondary">CIK</Badge>
							{:else}
								—
							{/if}
						</Table.Cell>
						<Table.Cell class="text-right">
							<div class="flex flex-col items-end justify-end gap-2 sm:flex-row">
								<Button variant="outline" size="sm" href="/admin/stats/keg-credits/{row.id}/edit">
									<Pencil class="size-4" />
									Edit
								</Button>
								<Button
									variant="outline"
									size="sm"
									type="button"
									class="text-destructive"
									onclick={() => (rowToDelete = row.id)}
								>
									<Trash2 class="size-4" />
									Delete
								</Button>
							</div>
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</div>

	{#if data.totalPages > 1}
		<nav class="mt-6 flex flex-wrap items-center justify-center gap-2">
			{#if data.page > 1}
				<Button variant="outline" href={pageHref(data.page - 1)}>Previous</Button>
			{/if}
			<span class="text-muted-foreground text-sm">Page {data.page}</span>
			{#if data.page < data.totalPages}
				<Button variant="outline" href={pageHref(data.page + 1)}>Next</Button>
			{/if}
		</nav>
	{/if}
</div>

{#if rowToDelete}
	{@const deleteRow = data.rows.find((r) => r.id === rowToDelete)}
	<Dialog.Root open={true} onOpenChange={() => (rowToDelete = null)}>
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>Delete these keg credits?</Dialog.Title>
				<Dialog.Description>
					{#if deleteRow}
						Are you sure you want to delete the row for
						<span class="text-foreground font-medium">{deleteRow.member_label}</span>
						(place {deleteRow.sort_order})? This cannot be undone.
					{:else}
						Are you sure you want to delete this row? This cannot be undone.
					{/if}
				</Dialog.Description>
			</Dialog.Header>
			<div class="flex flex-wrap justify-end gap-3 pt-4">
				<Button variant="outline" onclick={() => (rowToDelete = null)} disabled={deleteLoading}>
					Cancel
				</Button>
				<form
					method="POST"
					action="?/delete"
					class="inline"
					use:enhance={() => {
						deleteLoading = true;
						return async ({ update }) => {
							try {
								await update();
							} finally {
								deleteLoading = false;
							}
							rowToDelete = null;
						};
					}}
				>
					<input type="hidden" name="id" value={rowToDelete} />
					<Button type="submit" variant="destructive" class="gap-1" disabled={deleteLoading}>
						{#if deleteLoading}
							<Loader2 class="h-3 w-3 animate-spin" />
							Deleting…
						{:else}
							Delete
						{/if}
					</Button>
				</form>
			</div>
		</Dialog.Content>
	</Dialog.Root>
{/if}
