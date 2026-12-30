<script lang="ts">
	import { tick } from "svelte";
	import { superForm } from "sveltekit-superforms";
	import { zodClient } from "sveltekit-superforms/adapters";
	import { eventSchema } from "../event-schema";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import { Textarea } from "$lib/components/ui/textarea/index.js";
	import { Checkbox } from "$lib/components/ui/checkbox/index.js";
	import { ArrowLeft, Upload, X } from "@lucide/svelte";
	import { createUploadThing } from "$lib/utils";
	import EventDateTimeField from "$lib/components/EventDateTimeField.svelte";
	import type { PageData } from "./$types.js";

	const { data }: { data: PageData } = $props();

	const { form, errors, enhance, submitting } = superForm(data.form, {
		validators: zodClient(eventSchema)
	});

	// Image upload state
	let selectedImage = $state<File | null>(null);
	let imagePreview = $state<string | null>(null);
	let uploadedImageUrl = $state<string | null>(null);
	let uploadedImageKey = $state<string | null>(null);
	let hasPendingImageUpload = $state(false);
	let formEl = $state<HTMLFormElement | null>(null);
	let hiddenSubmitEl = $state<HTMLButtonElement | null>(null);

	$effect(() => {
		$form.img = uploadedImageUrl ?? "";
	});

	async function deleteUploadedImage(fileRef: { url?: string | null; key?: string | null }) {
		if (!fileRef.url && !fileRef.key) return;
		try {
			await fetch("/api/uploadthing/delete", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(fileRef)
			});
		} catch (error) {
			console.error("Failed to delete replaced image:", error);
		}
	}

	const { startUpload, isUploading } = createUploadThing("galleryImageUploader", {
		onUploadError: (error: Error) => {
			console.error("Upload failed:", error);
			alert(`Upload failed: ${error.message}`);
		}
	});

	function handleImageSelect(event: Event) {
		const target = event.target as HTMLInputElement;
		const file = target.files?.[0];

		if (file) {
			selectedImage = file;
			hasPendingImageUpload = true;
			// Create preview
			const reader = new FileReader();
			reader.onload = (e) => {
				imagePreview = e.target?.result as string;
			};
			reader.readAsDataURL(file);
		}
	}

	async function removeImage() {
		await deleteUploadedImage({ key: uploadedImageKey, url: uploadedImageUrl });
		selectedImage = null;
		imagePreview = null;
		uploadedImageUrl = null;
		uploadedImageKey = null;
		$form.img = "";
		hasPendingImageUpload = false;
		// Reset file input
		const fileInput = document.getElementById("image-upload") as HTMLInputElement;
		if (fileInput) fileInput.value = "";
	}

	async function uploadImage() {
		if (!selectedImage) return false;

		try {
			const res = await startUpload([selectedImage]);
			const file = res?.[0];
			const imageUrl = file?.serverData?.imageUrl ?? file?.ufsUrl ?? file?.url;
			const imageKey = file?.key;
			if (!imageUrl) return false;

			if (uploadedImageUrl && uploadedImageUrl !== imageUrl) {
				await deleteUploadedImage({ key: uploadedImageKey, url: uploadedImageUrl });
			}

			uploadedImageUrl = imageUrl;
			uploadedImageKey = imageKey ?? null;
			$form.img = imageUrl;
			hasPendingImageUpload = false;
			return true;
		} catch (error) {
			console.error("Upload failed:", error);
			return false;
		}
	}

	async function handlePrimarySubmit() {
		if (hasPendingImageUpload) {
			const ok = await uploadImage();
			if (!ok || !uploadedImageUrl) return;
			$form.img = uploadedImageUrl;
			await tick();
		}

		formEl?.requestSubmit(hiddenSubmitEl ?? undefined);
	}
</script>

<svelte:head>
	<title>Create Event - Island Beer Club Admin</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div class="min-w-0">
			<h1 class="text-3xl font-bold">Add an event</h1>
			<p class="text-muted-foreground mt-1">Only the name, date and time are needed.</p>
		</div>
		<HubBackLink href="/admin/events" size="sm" class="shrink-0 gap-2">
			<ArrowLeft class="h-4 w-4" />
			Back to events
		</HubBackLink>
	</div>

	<Card class="ibc-hub-surface bg-card/50 dark:bg-card/35 mx-auto w-full max-w-2xl">
		<CardHeader>
			<CardTitle>Event details</CardTitle>
		</CardHeader>
		<CardContent>
			<form bind:this={formEl} method="POST" use:enhance class="space-y-6">
				<input type="hidden" name="img" bind:value={$form.img} />

				<div class="space-y-2">
					<Label for="title">Event name</Label>
					<Input
						id="title"
						name="title"
						bind:value={$form.title}
						aria-invalid={$errors.title ? "true" : undefined}
						class={$errors.title ? "border-destructive" : ""}
					/>
					{#if $errors.title}
						<p class="text-destructive text-base font-semibold">{$errors.title}</p>
					{/if}
				</div>

				<div class="space-y-2">
					<Label for="description">Short description (optional)</Label>
					<Input id="description" name="description" bind:value={$form.description} />
					{#if $errors.description}
						<p class="text-destructive text-base font-semibold">{$errors.description}</p>
					{/if}
				</div>

				<div class="space-y-2">
					<EventDateTimeField
						id="event_date"
						name="event_date"
						bind:value={$form.event_date}
						aria-invalid={$errors.event_date ? "true" : undefined}
					/>
					{#if $errors.event_date}
						<p class="text-destructive text-base font-semibold">{$errors.event_date}</p>
					{/if}
				</div>

				<div class="space-y-2">
					<Label for="location">Where (optional)</Label>
					<Input id="location" name="location" bind:value={$form.location} />
					{#if $errors.location}
						<p class="text-destructive text-base font-semibold">{$errors.location}</p>
					{/if}
				</div>

				<div class="space-y-2">
					<Label for="content">More details (optional)</Label>
					<Textarea
						id="content"
						name="content"
						bind:value={$form.content}
						rows={6}
						class="resize-none"
					/>
					{#if $errors.content}
						<p class="text-destructive text-base font-semibold">{$errors.content}</p>
					{/if}
				</div>

				<!-- Event Banner Image Upload -->
				<div class="space-y-2">
					<p class="text-base font-semibold">Picture (optional)</p>
					<div class="space-y-4">
						{#if imagePreview}
							<div class="relative">
								<img
									src={imagePreview}
									alt="Event banner preview"
									class="h-48 w-full rounded-lg border object-cover"
								/>
								<Button
									type="button"
									variant="outline"
									size="sm"
									class="bg-background dark:bg-background absolute top-2 right-2"
									onclick={removeImage}
								>
									<X class="size-4" />
									Remove
								</Button>
							</div>
							{#if !uploadedImageUrl}
								<Button type="button" onclick={uploadImage} disabled={$isUploading} class="w-full">
									{$isUploading ? "Uploading…" : "Use this picture"}
								</Button>
							{:else}
								<p class="text-sm text-green-700 dark:text-green-400">
									✓ Image uploaded successfully
								</p>
							{/if}
						{:else}
							<div class="border-input rounded-lg border-2 border-dashed p-6">
								<div class="text-center">
									<Upload class="text-muted-foreground mx-auto mb-2 h-8 w-8" />
									<p class="text-muted-foreground mb-2 text-sm">Shown at the top of the event</p>
									<Input
										id="image-upload"
										type="file"
										accept="image/*"
										class="hidden"
										onchange={handleImageSelect}
									/>
									<Button
										type="button"
										variant="outline"
										onclick={() => document.getElementById("image-upload")?.click()}
									>
										Choose a picture
									</Button>
								</div>
							</div>
						{/if}
					</div>
				</div>

				<div class="flex min-h-11 items-center gap-3">
					<Checkbox id="is_published" name="is_published" bind:checked={$form.is_published} />
					<Label for="is_published" class="min-h-11">Show this event on the site</Label>
				</div>

				<div class="flex min-h-11 items-center gap-3">
					<Checkbox id="members_only" name="members_only" bind:checked={$form.members_only} />
					<Label for="members_only" class="min-h-11">Members only (visitors won’t see it)</Label>
				</div>

				<div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
					<Button type="button" variant="outline" size="lg" href="/admin/events">Cancel</Button>
					<Button
						type="button"
						size="lg"
						disabled={$submitting || $isUploading}
						onclick={handlePrimarySubmit}
					>
						{$submitting ? "Saving…" : $isUploading ? "Uploading…" : "Save event"}
					</Button>
					<button bind:this={hiddenSubmitEl} type="submit" class="hidden" aria-hidden="true"
					></button>
				</div>
			</form>
		</CardContent>
	</Card>
</div>
