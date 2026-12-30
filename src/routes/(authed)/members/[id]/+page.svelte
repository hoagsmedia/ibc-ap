<script lang="ts">
	import * as Card from "$lib/components/ui/card/index.js";
	import Avatar from "$lib/components/Avatar.svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import HubBackLink from "$lib/components/HubBackLink.svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { ArrowLeft, Mail, Calendar, Hash, Heart } from "@lucide/svelte";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();

	/** Calendar days are saved as midnight UTC; club time would show the day before. */
	function formatDate(date: Date | string | null, timeZone = "UTC"): string {
		if (!date) return "Not set";
		const parsedDate = typeof date === "string" ? new Date(date) : date;
		return new Intl.DateTimeFormat("en-US", {
			year: "numeric",
			month: "long",
			day: "numeric",
			timeZone
		}).format(parsedDate);
	}

	// Format role badge variant
	function getRoleBadgeVariant(role: string): "default" | "secondary" | "destructive" | "outline" {
		switch (role) {
			case "admin":
				return "outline";
			case "member":
				return "default";
			case "guest":
				return "secondary";
			default:
				return "outline";
		}
	}

	function getRoleBadgeClass(role: string): string {
		if (role === "admin") {
			return "border-red-500/35 bg-red-500/12 text-red-800 dark:border-red-400/30 dark:bg-red-500/18 dark:text-red-200";
		}
		return "";
	}
</script>

<svelte:head>
	<title>{data.member.name} - Member Details | Island Beer Club</title>
	<meta name="description" content="Member details for {data.member.name}" />
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="min-w-0 text-3xl font-bold">Member Details</h1>
		<HubBackLink href={data.backLink.href} size="sm" class="shrink-0 gap-2">
			<ArrowLeft class="size-4" />
			{data.backLink.label}
		</HubBackLink>
	</div>

	<div class="grid w-full min-w-0 gap-2 md:gap-6 lg:grid-cols-3">
		<!-- Profile Card -->
		<Card.Root class="w-full max-w-sm md:max-w-full lg:col-span-1">
			<Card.Header class="text-center">
				<div class="mx-auto mb-4">
					<Avatar
						class="size-24"
						name={data.member.name}
						img={data.member.img ?? undefined}
						dops={data.member.dops ?? undefined}
					/>
				</div>
				<Card.Title class="text-2xl">{data.member.name}</Card.Title>
				<Card.Description>
					<Badge
						variant={getRoleBadgeVariant(data.member.role)}
						class={getRoleBadgeClass(data.member.role)}
					>
						{data.member.role?.toUpperCase()}
					</Badge>
				</Card.Description>
			</Card.Header>
			<Card.Content class="space-y-4">
				<div class="text-muted-foreground flex items-center gap-2 text-sm">
					<Mail class="size-4" />
					{data.member.email ?? data.member.username ?? "N/A"}
				</div>
				{#if data.member.mbr}
					<div class="text-muted-foreground flex items-center gap-2 text-sm">
						<Hash class="size-4" />
						Member #{data.member.mbr}
					</div>
				{/if}
				{#if data.member.msd}
					<div class="text-muted-foreground flex items-center gap-2 text-sm">
						<Calendar class="size-4" />
						Member since {formatDate(data.member.msd)}
					</div>
				{/if}
				{#if data.member.dops_date}
					<div class="text-muted-foreground flex items-center gap-2 text-sm">
						<Calendar class="size-4" />
						Date of Permanent Sobriety: {formatDate(data.member.dops_date)}
					</div>
				{/if}
			</Card.Content>
		</Card.Root>

		<!-- Details Section -->
		<div class="space-y-6 lg:col-span-2">
			<!-- Personal Information -->
			<Card.Root class="w-full max-w-sm md:max-w-full">
				<Card.Header>
					<Card.Title>Personal Information</Card.Title>
				</Card.Header>
				<Card.Content class="space-y-4">
					{#if data.member.bio}
						<div>
							<h4 class="mb-2 font-medium">Bio</h4>
							<p class="text-muted-foreground text-sm">{data.member.bio}</p>
						</div>
					{/if}
					{#if data.member.hobbies}
						<div>
							<h4 class="mb-2 font-medium">Hobbies</h4>
							<p class="text-muted-foreground text-sm">{data.member.hobbies}</p>
						</div>
					{/if}
					{#if data.member.likes}
						<div>
							<h4 class="mb-2 flex items-center gap-2 font-medium">
								<Heart class="size-4" />
								Likes
							</h4>
							<p class="text-muted-foreground text-sm">{data.member.likes}</p>
						</div>
					{/if}
					{#if data.member.sponsor}
						<div>
							<h4 class="mb-2 font-medium">Sponsor</h4>
							<p class="text-muted-foreground text-sm">{data.member.sponsor}</p>
						</div>
					{/if}
				</Card.Content>
			</Card.Root>

			<!-- Club Information -->
			<Card.Root class="max-w-sm md:max-w-full">
				<Card.Header>
					<Card.Title>Club Information</Card.Title>
				</Card.Header>
				<Card.Content class="space-y-4">
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div>
							<h4 class="mb-2 font-medium">Member Number</h4>
							<p class="text-muted-foreground text-sm">
								{data.member.mbr || "Not assigned"}
							</p>
						</div>
						<div>
							<h4 class="mb-2 font-medium">Role</h4>
							<Badge
								variant={getRoleBadgeVariant(data.member.role)}
								class={getRoleBadgeClass(data.member.role)}
							>
								{data.member.role?.toUpperCase()}
							</Badge>
						</div>
						<div>
							<h4 class="mb-2 font-medium">Test Passed</h4>
							<p class="text-muted-foreground text-sm">
								{data.member.test_passed
									? formatDate(data.member.test_passed, "America/Los_Angeles")
									: "Not completed"}
							</p>
						</div>
						<div>
							<h4 class="mb-2 font-medium">Member Since</h4>
							<p class="text-muted-foreground text-sm">
								{data.member.msd ? formatDate(data.member.msd) : "Not set"}
							</p>
						</div>
						<div>
							<h4 class="mb-2 font-medium">Had Rung In</h4>
							<p class="text-muted-foreground text-sm">
								{data.member.rung_in_date ? formatDate(data.member.rung_in_date) : "Not set"}
							</p>
						</div>
					</div>
				</Card.Content>
			</Card.Root>

			{#if data.user?.role === "admin"}
				<!-- Actions -->
				<Card.Root class="w-full max-w-sm md:max-w-full">
					<Card.Header>
						<Card.Title>Actions</Card.Title>
					</Card.Header>
					<Card.Content>
						<div class="flex flex-col gap-2 md:flex-row">
							<Button
								variant="outline"
								href={`/members/${data.member.id}/edit?back=${data.backLink.key}`}
								>Edit Member</Button
							>
							<!-- <Button disabled variant="outline">Send Message</Button> -->
						</div>
					</Card.Content>
				</Card.Root>
			{/if}
		</div>
	</div>
</div>
