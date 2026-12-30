<script lang="ts">
	import * as Form from "$lib/components/ui/form/index.js";
	import Avatar from "$lib/components/Avatar.svelte";
	import * as Card from "$lib/components/ui/card/index.js";
	import * as Select from "$lib/components/ui/select/index.js";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Checkbox } from "$lib/components/ui/checkbox/index.js";
	import { Toaster } from "$lib/components/ui/sonner/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import DatePickerField from "$lib/components/DatePickerField.svelte";
	import { Textarea } from "$lib/components/ui/textarea/index.js";
	import { ArrowLeft, Check, Trash2, KeyRound } from "@lucide/svelte";
	import { toast } from "svelte-sonner";
	import { toastAdminActionFailure } from "$lib/admin-action-toast";
	import { memberSchema } from "./edit-member-schema";
	import { superForm } from "sveltekit-superforms";
	import { createUploadThing } from "$lib/utils";
	import { beforeNavigate, goto } from "$app/navigation";
	import { zodClient } from "sveltekit-superforms/adapters";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();
	let uploading = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let deleteDialogOpen = $state(false);
	let deleteConfirmText = $state("");
	let resetPasswordDialogOpen = $state(false);
	let deleteProfileImageDialogOpen = $state(false);
	let deletingProfileImage = $state(false);
	let unsavedDialogOpen = $state(false);
	let pendingNavigationHref = $state<string | null>(null);
	let memberEditFormEl = $state<HTMLFormElement | null>(null);

	type EditableMemberFields = {
		name: string;
		email: string;
		phone: string;
		address: string;
		bio: string;
		hobbies: string;
		img: string;
		role: string;
		likes: string;
		mbr: number | null;
		msd: string;
		dops: boolean;
		dops_date: string;
		rung_in_date: string;
		sponsor: string;
	};

	function getEditableSnapshot(member: Partial<EditableMemberFields>): EditableMemberFields {
		return {
			name: member.name ?? "",
			email: member.email ?? "",
			phone: member.phone ?? "",
			address: member.address ?? "",
			bio: member.bio ?? "",
			hobbies: member.hobbies ?? "",
			img: member.img ?? "",
			role: member.role ?? "",
			likes: member.likes ?? "",
			mbr: member.mbr ?? null,
			msd: member.msd ?? "",
			dops: Boolean(member.dops),
			dops_date: member.dops_date ?? "",
			rung_in_date: member.rung_in_date ?? "",
			sponsor: member.sponsor ?? ""
		};
	}

	function isEqualSnapshot(a: EditableMemberFields, b: EditableMemberFields): boolean {
		return JSON.stringify(a) === JSON.stringify(b);
	}

	// Check if current user is admin (for delete access)
	const isAdmin = $derived.by(() => data.user?.role === "admin");

	// Update form (explicit id: same page uses multiple superForms with the same `data.form`)
	const form = superForm(data.form, {
		id: "member-edit",
		validators: zodClient(memberSchema),
		resetForm: false,
		onResult: ({ result }) => {
			if (result.type === "redirect" || result.type === "success") {
				suppressUnsavedPrompt = true;
				baselineSnapshot = getEditableSnapshot($formData);
				toast.success("Member updated successfully!", {
					icon: Check,
					duration: 3000,
					position: "bottom-right",
					class: "bg-green-50 text-green-800",
					action: {
						label: "Close",
						onClick: () => toast.dismiss()
					}
				});

				if (pendingNavigationHref) {
					const targetHref = pendingNavigationHref;
					pendingNavigationHref = null;
					void goto(targetHref, { noScroll: true });
				}
			} else if (result.type === "failure") {
				toastAdminActionFailure(result.data, "Could not save changes. Check the form for errors.", {
					duration: 8000
				});
			}
		}
	});

	const { form: formData, enhance, submitting, message } = form;
	let baselineSnapshot = $state(getEditableSnapshot(data.form.data));
	const hasUnsavedChanges = $derived(
		!isEqualSnapshot(getEditableSnapshot($formData), baselineSnapshot)
	);
	let suppressUnsavedPrompt = $state(false);

	// Delete form
	const deleteForm = superForm(data.form, {
		id: "delete-member",
		resetForm: false,
		onResult: ({ result }) => {
			if (result.type === "success") {
				toast.success("Member deleted successfully!", {
					icon: Check,
					duration: 3000,
					position: "bottom-right"
				});
				// Redirect to members list after successful deletion
				window.location.href = "/dashboard/members";
			} else if (result.type === "failure") {
				toastAdminActionFailure(result.data, "Could not delete this member.");
			} else if (result.type === "error") {
				toast.error("Failed to delete member. Please try again.", {
					duration: 5000,
					position: "bottom-right"
				});
			}
			// Close dialog regardless
			deleteDialogOpen = false;
			deleteConfirmText = "";
		}
	});

	const { enhance: enhanceDelete, submitting: isDeleting } = deleteForm;

	// Reset password form
	const resetPasswordForm = superForm(data.form, {
		id: "member-edit-reset-password",
		resetForm: false,
		onResult: ({ result }) => {
			if (result.type === "success" && result.data?.success) {
				resetPasswordDialogOpen = false;
				toast.success(result.data.message ?? "Reset link sent.", {
					icon: Check,
					duration: 6000,
					position: "bottom-right"
				});
			} else if (result.type === "failure") {
				toastAdminActionFailure(result.data, "Failed to send password reset. Please try again.", {
					duration: 5000
				});
			} else if (result.type === "error") {
				toast.error("Failed to send password reset. Please try again.", {
					duration: 5000,
					position: "bottom-right"
				});
			}
		}
	});

	const { enhance: enhanceResetPassword, submitting: isResettingPassword } = resetPasswordForm;

	// Create UploadThing helper
	const { startUpload } = createUploadThing("updateMemberImage", {
		onClientUploadComplete: () => {
			uploading = false;
			// Refresh the page to show the new image
			window.location.reload();
		},
		onUploadError: (error: Error) => {
			uploading = false;
			alert(`Upload failed: ${error.message}`);
		},
		onUploadBegin: () => {
			uploading = true;
		}
	});

	function handleUploadClick() {
		if (fileInput) {
			fileInput.click();
		}
	}

	async function handleFileChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const files = target.files;
		if (files && files.length > 0) {
			try {
				await startUpload(Array.from(files));
			} catch (error) {
				uploading = false;
				console.error("Upload failed:", error);
			}
		}
	}

	async function confirmDeleteProfileImage() {
		deletingProfileImage = true;
		try {
			const response = await fetch("/api/profile-image/delete", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ memberId: data.member.id })
			});

			if (!response.ok) {
				const data = (await response.json().catch(() => ({}))) as { message?: string };
				throw new Error(data.message || "Failed to delete profile image");
			}

			window.location.reload();
		} catch (error) {
			deletingProfileImage = false;
			toast.error(error instanceof Error ? error.message : "Failed to delete profile image", {
				duration: 5000,
				position: "bottom-right"
			});
		}
	}

	function openDeleteDialog() {
		deleteConfirmText = "";
		deleteDialogOpen = true;
	}

	function closeDeleteDialog() {
		deleteDialogOpen = false;
		deleteConfirmText = "";
	}

	function openResetPasswordDialog() {
		resetPasswordDialogOpen = true;
	}

	function closeResetPasswordDialog() {
		resetPasswordDialogOpen = false;
	}

	beforeNavigate((nav) => {
		if (!hasUnsavedChanges || suppressUnsavedPrompt) return;
		if (nav.willUnload) return;
		nav.cancel();
		pendingNavigationHref = nav.to?.url
			? `${nav.to.url.pathname}${nav.to.url.search}${nav.to.url.hash}`
			: null;
		unsavedDialogOpen = true;
	});

	$effect(() => {
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!hasUnsavedChanges || suppressUnsavedPrompt) return;
			event.preventDefault();
			event.returnValue = "";
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	});

	function stayOnPage(): void {
		unsavedDialogOpen = false;
		pendingNavigationHref = null;
	}

	function discardAndLeave(): void {
		if (!pendingNavigationHref) {
			unsavedDialogOpen = false;
			return;
		}
		suppressUnsavedPrompt = true;
		const targetHref = pendingNavigationHref;
		pendingNavigationHref = null;
		unsavedDialogOpen = false;
		void goto(targetHref, { noScroll: true });
	}

	function saveAndLeave(): void {
		if (!memberEditFormEl) return;
		unsavedDialogOpen = false;
		memberEditFormEl.requestSubmit();
	}
</script>

<svelte:head>
	<title>Edit {data.member.name} | IBC Admin</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div class="min-w-0">
			<h1 class="min-w-0 text-3xl font-bold">Edit {data.member.name}</h1>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<Button
				href={`/members/${data.member.id}?back=${data.backLink.key}`}
				variant="outline"
				size="sm">View profile</Button
			>
			<HubBackLink href={data.backLink.href} size="sm" class="shrink-0 gap-2">
				<ArrowLeft class="size-4" />
				{data.backLink.label}
			</HubBackLink>
		</div>
	</div>

	<!-- Profile Image Section -->
	<Card.Root>
		<Card.Header>
			<Card.Title>Picture</Card.Title>
		</Card.Header>
		<Card.Content>
			<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
				<!-- Current member image -->
				<Avatar
					class="size-24"
					name={data.member?.name}
					img={data.member?.img || $formData.img}
					dops={$formData.dops}
				/>

				<Field.Set class="flex-1">
					<Field.Group>
						<Field.Field>
							<Field.Label for="profile-image-upload" class="sr-only">New picture</Field.Label>
							<div
								class="border-input hover:border-primary rounded-lg border-2 border-dashed p-6 text-center transition-colors"
							>
								{#if uploading}
									<div class="flex items-center justify-center">
										<div class="border-primary h-8 w-8 animate-spin rounded-full border-b-2"></div>
										<span class="text-muted-foreground ml-3 text-sm">Uploading…</span>
									</div>
								{:else}
									<input
										bind:this={fileInput}
										id="profile-image-upload"
										type="file"
										accept="image/*"
										onchange={handleFileChange}
										class="hidden"
									/>
									<div class="flex flex-wrap justify-center gap-2">
										<Button variant="outline" onclick={handleUploadClick} type="button">
											Choose a picture
										</Button>
										{#if data.member?.img || $formData.img}
											<Button
												variant="destructive"
												onclick={() => (deleteProfileImageDialogOpen = true)}
												type="button"
											>
												<Trash2 class="size-4" />
												Remove picture
											</Button>
										{/if}
									</div>
								{/if}
							</div>
							<Field.Description>Up to 8 MB</Field.Description>
						</Field.Field>
					</Field.Group>
				</Field.Set>
			</div>
		</Card.Content>
	</Card.Root>

	<!-- Member Details Form -->
	<form bind:this={memberEditFormEl} method="POST" action="?/update" use:enhance class="space-y-6">
		<input type="hidden" name="id" value={$formData.id} />

		<Card.Root>
			<Card.Header>
				<Card.Title>Contact details</Card.Title>
			</Card.Header>
			<Card.Content class="grid grid-cols-1 gap-6 md:grid-cols-2">
				<Form.Field {form} name="name">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Full name</Form.Label>
							<Input {...props} bind:value={$formData.name} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="email">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Email</Form.Label>
							<Input type="email" {...props} bind:value={$formData.email} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="phone">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Phone (optional)</Form.Label>
							<Input type="tel" {...props} bind:value={$formData.phone} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="address">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Mailing address (optional)</Form.Label>
							<Input {...props} bind:value={$formData.address} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Membership</Card.Title>
			</Card.Header>
			<Card.Content class="grid grid-cols-1 gap-6 md:grid-cols-2">
				<Form.Field {form} name="mbr">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Member number (blank if none yet)</Form.Label>
							<Input type="number" step="0.1" {...props} bind:value={$formData.mbr} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="msd" class="min-w-0">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Member since</Form.Label>
							<DatePickerField
								id={props.id}
								name={props.name}
								aria-invalid={props["aria-invalid"]}
								bind:value={$formData.msd}
								class="max-w-full min-w-0"
							/>
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="rung_in_date" class="min-w-0">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Date rung in (optional)</Form.Label>
							<DatePickerField
								id={props.id}
								name={props.name}
								aria-invalid={props["aria-invalid"]}
								bind:value={$formData.rung_in_date}
								class="max-w-full min-w-0"
							/>
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="sponsor">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Sponsor (optional)</Form.Label>
							<Input {...props} bind:value={$formData.sponsor} />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="role">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Type of account</Form.Label>
							<Select.Root type="single" bind:value={$formData.role} name={props.name}>
								<Select.Trigger {...props}>
									{$formData.role
										? $formData.role.charAt(0).toUpperCase() + $formData.role.slice(1)
										: "Choose one"}
								</Select.Trigger>
								<Select.Content>
									<Select.Group>
										<Select.Item value="guest" label="Guest">Guest</Select.Item>
										<Select.Item value="member" label="Member">Member</Select.Item>
										<Select.Item value="admin" label="Admin">Admin</Select.Item>
									</Select.Group>
								</Select.Content>
							</Select.Root>
						{/snippet}
					</Form.Control>
					<Form.Description>Admins can change everything on this site.</Form.Description>
					<Form.FieldErrors />
				</Form.Field>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>About</Card.Title>
			</Card.Header>
			<Card.Content class="space-y-6">
				<Form.Field {form} name="bio">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Bio</Form.Label>
							<Textarea {...props} bind:value={$formData.bio} rows={6} class="min-h-36" />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="hobbies">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Hobbies</Form.Label>
							<Textarea {...props} bind:value={$formData.hobbies} rows={6} class="min-h-36" />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="likes">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Likes</Form.Label>
							<Textarea {...props} bind:value={$formData.likes} rows={6} class="min-h-36" />
						{/snippet}
					</Form.Control>
					<Form.FieldErrors />
				</Form.Field>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>If a member has passed away</Card.Title>
			</Card.Header>
			<Card.Content class="grid grid-cols-1 gap-6 md:grid-cols-2">
				<Form.Field {form} name="dops" class="md:col-span-2">
					<Form.Control>
						{#snippet children({ props })}
							<div class="flex min-h-11 items-center gap-3">
								<Checkbox {...props} bind:checked={$formData.dops} />
								<Form.Label class="min-h-11">This member has passed away</Form.Label>
							</div>
						{/snippet}
					</Form.Control>
					<Form.Description>They won’t be listed for keg duty.</Form.Description>
					<Form.FieldErrors />
				</Form.Field>

				<Form.Field {form} name="dops_date" class="min-w-0">
					<Form.Control>
						{#snippet children({ props })}
							<Form.Label>Date of Permanent Sobriety (DOPS)</Form.Label>
							<Input
								type="text"
								{...props}
								bind:value={$formData.dops_date}
								inputmode="numeric"
								autocomplete="off"
								spellcheck={false}
								class="min-w-0"
							/>
						{/snippet}
					</Form.Control>
					<Form.Description>Year-month-day, for example 2020-05-06.</Form.Description>
					<Form.FieldErrors />
				</Form.Field>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Signing in</Card.Title>
				<Card.Description>
					Username: <span class="text-foreground">{data.member.username || "Not set"}</span>
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Button
					type="button"
					variant="outline"
					onclick={openResetPasswordDialog}
					class="w-full sm:w-auto"
				>
					<KeyRound class="size-4" />
					Reset password
				</Button>
			</Card.Content>
		</Card.Root>

		{#if isAdmin}
			<div
				class="bg-card sticky bottom-0 z-30 -mx-4 flex gap-3 border-t p-4 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0"
			>
				<Button
					type="button"
					variant="outline"
					size="lg"
					class="flex-1 sm:flex-none"
					onclick={() => history.back()}>{$message ? "Close" : "Cancel"}</Button
				>
				<Button type="submit" size="lg" class="flex-1" disabled={$submitting}
					>{$submitting ? "Saving…" : "Save changes"}</Button
				>
			</div>
			<Button
				type="button"
				variant="ghost"
				onclick={openDeleteDialog}
				class="text-destructive w-full gap-2 sm:w-auto"
			>
				<Trash2 class="size-4" />
				Delete this member
			</Button>
		{/if}
	</form>
</div>

<Dialog.Root bind:open={deleteProfileImageDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title class="text-destructive flex items-center gap-2">
				<Trash2 class="size-5" />
				Remove this picture?
			</Dialog.Title>
			<Dialog.Description>You can add a new one at any time.</Dialog.Description>
		</Dialog.Header>

		<Dialog.Footer class="mt-4 flex gap-2">
			<Button
				type="button"
				variant="outline"
				onclick={() => (deleteProfileImageDialogOpen = false)}
				disabled={deletingProfileImage}
			>
				No
			</Button>
			<Button
				type="button"
				variant="destructive"
				onclick={confirmDeleteProfileImage}
				disabled={deletingProfileImage}
			>
				{deletingProfileImage ? "Deleting..." : "Yes, delete it"}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<!-- Delete Confirmation Dialog -->
<Dialog.Root bind:open={deleteDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title class="text-destructive flex items-center gap-2">
				<Trash2 class="size-5" />
				Delete {data.member.name}?
			</Dialog.Title>
			<Dialog.Description>
				This removes their profile, account and pictures for good. You can’t undo it.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/delete" use:enhanceDelete>
			<!-- Hidden input to pass the member ID -->
			<input type="hidden" name="id" value={data.member.id} />

			<div class="space-y-4">
				<div class="space-y-2">
					<label for="delete-confirm" class="text-base font-semibold">
						To go ahead, type <strong>DELETE</strong> in the box below:
					</label>
					<Input
						id="delete-confirm"
						name="confirmText"
						bind:value={deleteConfirmText}
						class="font-mono"
					/>
				</div>
			</div>

			<Dialog.Footer class="mt-4 flex gap-2">
				<Button type="button" variant="outline" onclick={closeDeleteDialog} disabled={$isDeleting}
					>Cancel</Button
				>
				<Button
					type="submit"
					variant="destructive"
					disabled={deleteConfirmText !== "DELETE" || $isDeleting}
					class="flex items-center gap-2"
				>
					{#if $isDeleting}
						<div
							class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
						></div>
						Deleting...
					{:else}
						<Trash2 class="size-4" />
						Delete Member
					{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<!-- Unsaved Changes Navigation Guard -->
<Dialog.Root bind:open={unsavedDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Unsaved changes</Dialog.Title>
			<Dialog.Description>
				You have unsaved changes on this member profile. Save before leaving, or discard your edits.
			</Dialog.Description>
		</Dialog.Header>

		<Dialog.Footer class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
			<Button type="button" variant="outline" onclick={stayOnPage}>Stay on page</Button>
			<Button type="button" variant="destructive" onclick={discardAndLeave}
				>Discard and leave</Button
			>
			<Button type="button" onclick={saveAndLeave} disabled={$submitting}>
				{$submitting ? "Saving..." : "Save and leave"}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<!-- Password Reset Dialog — sends member a one-time email link (Resend) -->
<Dialog.Root bind:open={resetPasswordDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2">
				<KeyRound class="size-5" />
				Send password reset
			</Dialog.Title>
			<Dialog.Description>
				We will email {data.member.name} a one-time link to choose a new password. The link expires in
				one hour. Their current password keeps working until they complete the reset.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/resetPassword" use:enhanceResetPassword>
			<input type="hidden" name="userId" value={data.member.id} />
			<div class="space-y-4">
				{#if !data.member.email?.trim()}
					<div class="bg-destructive/10 text-destructive rounded-md p-4 text-sm">
						This member has no email on file. Add an email to the profile before sending a reset.
					</div>
				{:else}
					<div class="bg-muted/50 rounded-md p-4 text-sm">
						<strong class="text-foreground">To:</strong>
						<span class="text-muted-foreground ml-1">{data.member.email}</span>
					</div>
				{/if}
			</div>

			<Dialog.Footer class="mt-4 flex gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={closeResetPasswordDialog}
					disabled={$isResettingPassword}
				>
					Cancel
				</Button>
				<Button
					type="submit"
					disabled={$isResettingPassword || !data.member.email?.trim()}
					class="flex items-center gap-2"
				>
					{#if $isResettingPassword}
						<div
							class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
						></div>
						Sending…
					{:else}
						<KeyRound class="size-4" />
						Send reset email
					{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Toaster closeButton />
