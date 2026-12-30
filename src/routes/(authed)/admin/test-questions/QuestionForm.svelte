<script lang="ts">
	import { untrack } from "svelte";
	import { enhance } from "$app/forms";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import * as Alert from "$lib/components/ui/alert/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import { Textarea } from "$lib/components/ui/textarea/index.js";
	import { ArrowLeft, Plus, X } from "@lucide/svelte";

	type Props = {
		title: string;
		description: string;
		question?: {
			question: string;
			options: string[];
			correct_option: number;
			explanation: string | null;
		};
		message?: string;
	};

	const { title, description, question, message }: Props = $props();

	const MIN_OPTIONS = 2;
	const MAX_OPTIONS = 6;

	let nextKey = 0;
	const toOption = (text: string) => ({ key: nextKey++, text });

	// The form owns its values after the first render, so typing survives a failed save.
	const initial = untrack(() => question);
	let text = $state(initial?.question ?? "");
	let explanation = $state(initial?.explanation ?? "");
	let options = $state((initial?.options ?? ["", "", "", ""]).map(toOption));
	let correctKey = $state(initial?.correct_option);
	let saving = $state(false);

	function removeOption(key: number) {
		options = options.filter((o) => o.key !== key);
		if (correctKey === key) correctKey = undefined;
	}
</script>

<svelte:head>
	<title>{title} | IBC Admin</title>
</svelte:head>

<div class="mx-auto w-full max-w-2xl min-w-0">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-4">
		<h1 class="min-w-0 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
		<HubBackLink href="/admin/test-questions" size="sm" class="shrink-0 gap-2">
			<ArrowLeft class="h-4 w-4" />
			Test questions
		</HubBackLink>
	</div>
	<Card.Root>
		<Card.Header>
			<Card.Description>{description}</Card.Description>
		</Card.Header>
		<Card.Content>
			<form
				method="POST"
				class="space-y-6"
				use:enhance={() => {
					saving = true;
					return async ({ update }) => {
						await update({ reset: false });
						saving = false;
					};
				}}
			>
				{#if message}
					<Alert.Root variant="destructive">
						<Alert.Title>Not saved</Alert.Title>
						<Alert.Description>{message}</Alert.Description>
					</Alert.Root>
				{/if}

				<div class="space-y-2">
					<Label for="question">Question</Label>
					<Textarea id="question" name="question" bind:value={text} required maxlength={500} />
				</div>

				<fieldset class="space-y-2">
					<legend class="text-base font-semibold">Answers</legend>
					<p class="text-muted-foreground text-sm">Tap the circle next to the correct answer.</p>
					{#each options as option, index (option.key)}
						<div class="flex items-center gap-1 sm:gap-2">
							<label class="flex size-11 shrink-0 items-center justify-center">
								<input
									type="radio"
									name="correct_option"
									value={index}
									checked={correctKey === option.key}
									onchange={() => (correctKey = option.key)}
									required
									aria-label="Answer {index + 1} is correct"
									class="accent-primary size-7 shrink-0"
								/>
							</label>
							<Input
								name="option"
								bind:value={option.text}
								required
								maxlength={300}
								aria-label="Answer {index + 1}"
							/>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								class="shrink-0"
								disabled={options.length <= MIN_OPTIONS}
								onclick={() => removeOption(option.key)}
								aria-label="Remove answer {index + 1}"
							>
								<X class="h-4 w-4" />
							</Button>
						</div>
					{/each}
					{#if options.length < MAX_OPTIONS}
						<Button
							type="button"
							variant="outline"
							size="sm"
							class="gap-2"
							onclick={() => options.push(toOption(""))}
						>
							<Plus class="h-4 w-4" />
							Add answer
						</Button>
					{/if}
				</fieldset>

				<div class="space-y-2">
					<Label for="explanation">Explanation (optional)</Label>
					<Textarea
						id="explanation"
						name="explanation"
						bind:value={explanation}
						maxlength={1000}
						aria-describedby="explanation-help"
					/>
					<p id="explanation-help" class="text-muted-foreground text-sm">
						Shown with the results when someone doesn’t pass.
					</p>
				</div>

				<Button type="submit" size="lg" class="w-full" disabled={saving}>
					{saving ? "Saving…" : "Save question"}
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
