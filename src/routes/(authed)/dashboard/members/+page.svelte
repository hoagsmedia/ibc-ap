<script lang="ts">
	import { page } from "$app/state";
	import * as Table from "$lib/components/ui/table/index.js";
	import * as Pagination from "$lib/components/ui/pagination/index.js";
	import Avatar from "$lib/components/Avatar.svelte";
	import {
		ArrowLeft,
		ChevronRightIcon,
		ChevronLeftIcon,
		Eye,
		Pencil,
		UserPlus
	} from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Search } from "@lucide/svelte";
	import { goto } from "$app/navigation";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	type MemberRow = PageProps["data"]["members"][number];
	type PaginationData = PageProps["data"]["pagination"];

	const members = $derived.by((): MemberRow[] => data.members);
	const pagination = $derived.by((): PaginationData => data.pagination);
	const urlSearchTerm = $derived(data.searchTerm ?? "");

	// eslint-disable-next-line svelte/prefer-writable-derived -- draft must reset from URL on navigation; writable $derived fights intentional typing vs server search param.
	let searchTerm = $state("");

	$effect.pre(() => {
		searchTerm = urlSearchTerm;
	});

	const isAdmin = $derived(page.data.user?.role === "admin");
	let searchTimeout: ReturnType<typeof setTimeout> | null = null;

	function memberRowHref(memberId: string): string {
		return isAdmin ? `/members/${memberId}/edit` : `/members/${memberId}`;
	}

	function goToMemberRow(memberId: string): void {
		void goto(memberRowHref(memberId));
	}

	function memberRowKeydown(e: KeyboardEvent, memberId: string): void {
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			goToMemberRow(memberId);
		}
	}

	function navigateToServer(pageNum: number): void {
		const params = new URLSearchParams();
		params.set("page", pageNum.toString());
		params.set("perPage", pagination.perPage.toString());
		if (searchTerm.trim()) {
			params.set("search", searchTerm.trim());
		}
		const nextQuery = params.toString();
		const currentQuery = page.url.searchParams.toString();
		if (nextQuery === currentQuery) return;

		void goto(`/dashboard/members?${nextQuery}`, {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	function handlePageChange(newPage: number): void {
		navigateToServer(newPage);
	}

	function handleSearch(): void {
		if (searchTimeout) clearTimeout(searchTimeout);

		searchTimeout = setTimeout(() => {
			navigateToServer(1);
		}, 300);
	}

	$effect(() => {
		return () => {
			if (searchTimeout) clearTimeout(searchTimeout);
		};
	});
</script>

<svelte:head>
	<title>Member directory | Island Beer Club</title>
	<meta
		name="description"
		content="Search the Island Beer Club member directory (signed-in members)."
	/>
</svelte:head>

<div class="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 max-md:overflow-x-clip md:w-full">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="min-w-0">
			<h1 class="text-3xl font-bold">Member directory</h1>
			<p class="text-muted-foreground text-sm">
				{pagination.totalCount}
				{pagination.totalCount === 1 ? "member" : "members"}
				{#if pagination.totalPages > 1}
					· page {pagination.page} of {pagination.totalPages}
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2 self-start sm:self-center">
			{#if isAdmin}
				<Button href="/dashboard/members/create" size="sm" class="gap-2">
					<UserPlus class="size-4" />
					Add member
				</Button>
			{/if}
			<HubBackLink href="/dashboard" size="sm" class="gap-2">
				<ArrowLeft class="size-4" />
				Back to dashboard
			</HubBackLink>
		</div>
	</div>

	<div class="flex min-w-0 items-center gap-2">
		<div class="relative min-w-0 flex-1">
			<Search
				class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
			/>
			<Input
				bind:value={searchTerm}
				oninput={handleSearch}
				type="search"
				placeholder="Name, email or number"
				class="border-border/60 bg-muted/30 focus-visible:ring-primary/40 pl-10 shadow-none"
				aria-label="Search members"
			/>
		</div>
	</div>

	<div class="hub-members-table-host ibc-hub-surface overflow-hidden">
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head class="hidden w-16 sm:table-cell">Picture</Table.Head>
					<Table.Head class="min-w-0">Name</Table.Head>
					<Table.Head class="hidden w-28 sm:table-cell">Member #</Table.Head>
					<Table.Head class="hidden lg:table-cell">Email</Table.Head>
					<Table.Head class="w-24" scope="col">
						<span class="sr-only">{isAdmin ? "Edit member" : "View member"}</span>
					</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#if members.length === 0}
					<Table.Row>
						<Table.Cell class="py-6 text-center text-sm" colspan={5}>
							{searchTerm ? "No members found for your search" : "No members found"}
						</Table.Cell>
					</Table.Row>
				{:else}
					{#each members as member (member.id)}
						<Table.Row
							class="group focus-visible:ring-ring cursor-pointer focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none"
							role="link"
							tabindex={0}
							aria-label={isAdmin
								? `Edit member ${member.name || "member"}`
								: `View member ${member.name || "member"}`}
							onclick={() => goToMemberRow(member.id)}
							onkeydown={(e) => memberRowKeydown(e, member.id)}
						>
							<Table.Cell class="hidden sm:table-cell">
								<div class="flex">
									<Avatar
										class="size-10"
										name={member.name}
										img={member.img ?? undefined}
										dops={member.dops ?? undefined}
									/>
								</div>
							</Table.Cell>
							<Table.Cell class="min-w-0 whitespace-normal">
								<span class="text-foreground text-base font-semibold break-words"
									>{member.name || "N/A"}</span
								>
								<span class="text-muted-foreground block text-sm sm:hidden"
									>{member.mbr ? `Member #${member.mbr}` : "No number yet"}</span
								>
							</Table.Cell>
							<Table.Cell class="hidden tabular-nums sm:table-cell"
								>{member.mbr || "N/A"}</Table.Cell
							>
							<Table.Cell class="hidden break-all whitespace-normal lg:table-cell"
								>{member.email ?? member.username ?? "N/A"}</Table.Cell
							>
							<Table.Cell class="text-right">
								<span
									class="text-primary inline-flex min-h-11 items-center gap-2 text-base font-semibold"
									aria-hidden="true"
								>
									{#if isAdmin}
										<Pencil class="size-4 shrink-0" />
										Edit
									{:else}
										<Eye class="size-4 shrink-0" />
										View
									{/if}
								</span>
							</Table.Cell>
						</Table.Row>
					{/each}
				{/if}
			</Table.Body>
		</Table.Root>
	</div>

	<div class="mt-6 flex min-w-0 items-center justify-center">
		<Pagination.Root
			class="max-w-full min-w-0 justify-center"
			count={pagination.totalCount}
			perPage={pagination.perPage}
			page={pagination.page}
		>
			{#snippet children({ pages, currentPage })}
				<Pagination.Content class="max-w-full flex-wrap justify-center gap-y-2">
					<Pagination.Item>
						<Pagination.PrevButton
							onclick={() => handlePageChange(currentPage - 1)}
							disabled={currentPage === 1}
						>
							<ChevronLeftIcon class="size-4" />
							<span class="hidden sm:block">Previous</span>
						</Pagination.PrevButton>
					</Pagination.Item>
					{#each pages as pageItem (pageItem.key)}
						{#if pageItem.type === "ellipsis"}
							<Pagination.Item>
								<Pagination.Ellipsis />
							</Pagination.Item>
						{:else}
							<Pagination.Item>
								<Pagination.Link
									page={pageItem}
									isActive={currentPage === pageItem.value}
									onclick={() => handlePageChange(pageItem.value)}
								>
									{pageItem.value}
								</Pagination.Link>
							</Pagination.Item>
						{/if}
					{/each}
					<Pagination.Item>
						<Pagination.NextButton
							onclick={() => handlePageChange(currentPage + 1)}
							disabled={currentPage === pagination.totalPages}
						>
							<span class="hidden sm:block">Next</span>
							<ChevronRightIcon class="size-4" />
						</Pagination.NextButton>
					</Pagination.Item>
				</Pagination.Content>
			{/snippet}
		</Pagination.Root>
	</div>
</div>
