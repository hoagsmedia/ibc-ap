<script lang="ts">
	import { formatEventDate, formatEventTime } from "$lib/event-dates.js";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import {
		Card,
		CardContent,
		CardDescription,
		CardHeader,
		CardTitle
	} from "$lib/components/ui/card/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Plus, Calendar, MapPin, Edit, Trash2, Eye, EyeOff, Loader2 } from "@lucide/svelte";
	import { enhance } from "$app/forms";
	import { page } from "$app/state";
	import * as Alert from "$lib/components/ui/alert/index.js";
	import type { ActionData, PageData } from "./$types.js";

	const { data, form }: { data: PageData; form: ActionData } = $props();

	// Set by the actions here, or passed along when the create and edit pages redirect back.
	const publicPage = $derived(
		form && "publicPage" in form ? form.publicPage : page.url.searchParams.get("publicPage")
	);

	// Track loading states for each event's publish/unpublish action
	let loadingStates = $state<Record<string, boolean>>({});
	let deleteLoadingStates = $state<Record<string, boolean>>({});
	let eventToDelete = $state<string | null>(null);
</script>

<svelte:head>
	<title>Events Management - Island Beer Club Admin</title>
</svelte:head>

<div class="container mx-auto max-w-full px-4 py-8">
	<div class="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
		<div class="min-w-0">
			<h1 class="text-3xl font-bold">Events Management</h1>
			<p class="text-muted-foreground">Create and manage club events</p>
		</div>
		<Button href="/admin/events/create" class="shrink-0 gap-2 sm:self-start">
			<Plus class="h-4 w-4" />
			Create Event
		</Button>
	</div>

	{#if publicPage === "updating"}
		<Alert.Root class="mb-6">
			<Alert.Title>Saved</Alert.Title>
			<Alert.Description>The public Events page will update in a few minutes.</Alert.Description>
		</Alert.Root>
	{:else if publicPage === "failed"}
		<Alert.Root variant="destructive" class="mb-6">
			<Alert.Title>Saved, but the public Events page wasn't updated</Alert.Title>
			<Alert.Description>
				<p>Visitors still see the old version.</p>
				<form method="POST" action="?/rebuildPublicPage" class="mt-2" use:enhance>
					<Button type="submit" variant="outline" size="sm">Try again</Button>
				</form>
			</Alert.Description>
		</Alert.Root>
	{/if}

	{#if data.events.length === 0}
		<Card>
			<CardContent class="flex min-h-[200px] flex-col items-center justify-center text-center">
				<Calendar class="text-muted-foreground mb-4 h-12 w-12" />
				<h3 class="mb-2 text-lg font-semibold">No events yet</h3>
				<p class="text-muted-foreground mb-4">Get started by creating your first event.</p>
				<Button href="/admin/events/create" class="gap-2">
					<Plus class="h-4 w-4" />
					Create Event
				</Button>
			</CardContent>
		</Card>
	{:else}
		<div class="grid gap-6">
			{#each data.events as event (event.id)}
				<Card class="min-w-0 overflow-hidden">
					<CardHeader class="space-y-4">
						<div class="flex min-w-0 flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6">
							<div class="min-w-0 flex-1 space-y-1">
								<div class="flex flex-wrap items-center gap-2">
									<CardTitle class="text-xl">{event.title}</CardTitle>
									{#if event.members_only}
										<Badge variant="secondary">Members only</Badge>
									{/if}
								</div>
								{#if event.description}
									<CardDescription>{event.description}</CardDescription>
								{/if}
							</div>
							<div
								class="flex w-full min-w-0 shrink-0 flex-wrap gap-2 md:w-auto md:max-w-full md:justify-end"
							>
								<!-- Toggle Publish/Unpublish -->
								<form
									method="POST"
									action="?/togglePublish"
									class="min-w-0"
									use:enhance={() => {
										loadingStates[event.id] = true;
										return async ({ update }) => {
											await update();
											loadingStates[event.id] = false;
										};
									}}
								>
									<input type="hidden" name="eventId" value={event.id} />
									<input type="hidden" name="currentStatus" value={event.is_published} />
									<Button
										type="submit"
										variant="outline"
										size="sm"
										disabled={loadingStates[event.id]}
										class="max-w-full gap-1 {event.is_published === 1
											? 'text-orange-600 hover:bg-orange-500/10 dark:text-orange-400 dark:hover:bg-orange-500/15'
											: 'text-green-600 hover:bg-green-500/10 dark:text-green-400 dark:hover:bg-green-500/15'}"
									>
										{#if loadingStates[event.id]}
											<Loader2 class="h-3 w-3 shrink-0 animate-spin" />
											<span class="truncate"
												>{event.is_published === 1 ? "Unpublishing..." : "Publishing..."}</span
											>
										{:else if event.is_published === 1}
											<EyeOff class="h-3 w-3 shrink-0" />
											Unpublish
										{:else}
											<Eye class="h-3 w-3 shrink-0" />
											Publish
										{/if}
									</Button>
								</form>

								<!-- Delete Button -->
								<Button
									variant="outline"
									size="sm"
									class="text-destructive gap-1 hover:bg-destructive hover:text-destructive-foreground"
									onclick={() => (eventToDelete = event.id)}
								>
									<Trash2 class="h-3 w-3 shrink-0" />
									Delete
								</Button>
								<Button
									href={`/admin/events/${event.id}/edit`}
									variant="outline"
									size="sm"
									class="gap-1"
								>
									<Edit class="h-3 w-3 shrink-0" />
									Edit
								</Button>
							</div>
						</div>
					</CardHeader>
					<CardContent>
						{#if event.img}
							<div class="mb-4">
								<img
									src={event.img}
									alt={event.title}
									class="aspect-video w-full rounded-lg object-cover shadow-sm"
								/>
							</div>
						{/if}
						<div class="text-muted-foreground space-y-2 text-sm">
							{#if event.event_date}
								<div class="flex items-center gap-2">
									<Calendar class="h-4 w-4" />
									{formatEventDate(event.event_date)} at {formatEventTime(event.event_date)}
								</div>
							{/if}
							{#if event.location}
								<div class="flex items-center gap-2">
									<MapPin class="h-4 w-4" />
									{event.location}
								</div>
							{/if}
						</div>
						{#if event.content}
							<div class="mt-4">
								<p class="line-clamp-3 text-sm">{event.content}</p>
							</div>
						{/if}
					</CardContent>
				</Card>
			{/each}
		</div>
	{/if}
</div>

<!-- Delete Confirmation Dialog -->
{#if eventToDelete}
	{@const eventTitle = data.events.find((e) => e.id === eventToDelete)?.title ?? "Unknown Event"}
	<Dialog.Root open={true} onOpenChange={() => (eventToDelete = null)}>
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>Delete Event</Dialog.Title>
				<Dialog.Description>
					Are you sure you want to delete "{eventTitle}"? This action cannot be undone and will
					permanently remove the event from the system.
				</Dialog.Description>
			</Dialog.Header>
			<div class="flex justify-end gap-3 pt-6">
				<Button variant="outline" onclick={() => (eventToDelete = null)}>Cancel</Button>
				<form
					method="POST"
					action="?/delete"
					class="inline"
					use:enhance={() => {
						if (eventToDelete) {
							deleteLoadingStates[eventToDelete] = true;
						}
						return async ({ update }) => {
							await update();
							if (eventToDelete) {
								deleteLoadingStates[eventToDelete] = false;
							}
							eventToDelete = null;
						};
					}}
				>
					<input type="hidden" name="eventId" value={eventToDelete} />
					<Button
						type="submit"
						variant="destructive"
						disabled={eventToDelete ? deleteLoadingStates[eventToDelete] : false}
						class="gap-1"
					>
						{#if eventToDelete && deleteLoadingStates[eventToDelete]}
							<Loader2 class="h-3 w-3 animate-spin" />
							Deleting...
						{:else}
							Delete Event
						{/if}
					</Button>
				</form>
			</div>
		</Dialog.Content>
	</Dialog.Root>
{/if}
