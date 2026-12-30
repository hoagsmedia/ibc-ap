<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { toastAdminActionFailure } from "$lib/admin-action-toast";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "@lucide/svelte";
	import type { PageProps } from "./$types";

	const { data }: PageProps = $props();

	let busy = $state(false);
	let deleteOpen = $state(false);
	let deleting = $state<PageProps["data"]["questions"][number]>();

	const activeCount = $derived(data.questions.filter((q) => q.active).length);

	const submit: SubmitFunction = () => {
		busy = true;
		return async ({ result, update }) => {
			if (result.type === "failure") {
				toastAdminActionFailure(result.data, "Could not save that change.");
			}
			await update();
			busy = false;
			deleteOpen = false;
		};
	};
</script>

<svelte:head>
	<title>Test questions (admin) | IBC</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-6">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="min-w-0">
			<h1 class="text-3xl font-bold">Test questions</h1>
			<p class="text-muted-foreground text-base">
				{activeCount} of {data.questions.length} on the test. Prospects must get every one right to pass.
			</p>
		</div>
		<Button href="/admin/test-questions/create" class="gap-2">
			<Plus class="h-4 w-4" />
			Add question
		</Button>
	</div>

	<ol class="flex flex-col gap-3">
		{#each data.questions as question, index (question.id)}
			<li class="ibc-hub-surface flex flex-col gap-4 p-4 sm:p-5">
				<div class="min-w-0 flex-1 space-y-1">
					<p class="text-lg font-semibold break-words">{index + 1}. {question.question}</p>
					<p class="text-muted-foreground text-base break-words">
						Correct answer: {question.options[question.correct_option]}
					</p>
					{#if !question.active}
						<Badge variant="secondary">Off the test</Badge>
					{/if}
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<form method="POST" action="?/move" class="flex gap-2" use:enhance={submit}>
						<input type="hidden" name="id" value={question.id} />
						<Button
							type="submit"
							name="direction"
							value="up"
							variant="outline"
							size="icon"
							disabled={busy || index === 0}
							aria-label="Move up: {question.question}"
						>
							<ArrowUp class="h-4 w-4" />
						</Button>
						<Button
							type="submit"
							name="direction"
							value="down"
							variant="outline"
							size="icon"
							disabled={busy || index === data.questions.length - 1}
							aria-label="Move down: {question.question}"
						>
							<ArrowDown class="h-4 w-4" />
						</Button>
					</form>
					<form method="POST" action="?/setActive" use:enhance={submit}>
						<input type="hidden" name="id" value={question.id} />
						<input type="hidden" name="active" value={!question.active} />
						<Button
							type="submit"
							variant="outline"
							size="sm"
							disabled={busy}
							aria-label="{question.active ? 'Turn off' : 'Turn on'}: {question.question}"
						>
							{question.active ? "Turn off" : "Turn on"}
						</Button>
					</form>
					<Button
						variant="outline"
						size="sm"
						href="/admin/test-questions/{question.id}/edit"
						aria-label="Edit: {question.question}"
					>
						<Pencil class="size-4" />
						Edit
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="text-destructive"
						disabled={busy}
						onclick={() => {
							deleting = question;
							deleteOpen = true;
						}}
						aria-label="Delete: {question.question}"
					>
						<Trash2 class="size-4" />
						Delete
					</Button>
				</div>
			</li>
		{/each}
	</ol>
</div>

<Dialog.Root bind:open={deleteOpen}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Delete this question?</Dialog.Title>
			<Dialog.Description>
				“{deleting?.question}” will be gone for good. To keep it for later, turn it off instead.
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (deleteOpen = false)}>Cancel</Button>
			<form method="POST" action="?/delete" use:enhance={submit}>
				<input type="hidden" name="id" value={deleting?.id} />
				<Button type="submit" variant="destructive" disabled={busy}>Delete question</Button>
			</form>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
