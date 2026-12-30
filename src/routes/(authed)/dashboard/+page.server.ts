import { refreshCachedUser } from "$lib/server/auth";
import { dev } from "$app/environment";
import type { PageServerLoad, Actions } from "./$types";
import {
	createInvitationToken,
	deleteUnusedInvitationForOwner,
	getInvitationsByUser,
	getInvitationCountInWindow,
	getSendableInvitationForUser,
	INVITATION_MEMBER_WEEKLY_LIMIT,
	INVITATION_LIMIT_WINDOW_DAYS
} from "$lib/server/invitations";
import {
	isResendInviteConfigured,
	sendInvitationLinkEmail
} from "$lib/server/send-invitation-email";
import { fail, redirect } from "@sveltejs/kit";
import { db } from "$lib/server/db";
import { getDashboardClubStats } from "$lib/server/dashboard-club-stats-cache";
import { clubNow } from "$lib/event-dates";
import { events, users, type Event } from "$lib/server/db/schema";
import { ibcDebugEnabled } from "$lib/server/ibc-debug";
import { canAccessPlatform } from "$lib/server/account-access";
import type { RolloutProgress } from "$lib/member-rollout-progress";
import {
	canUserSendMemberRolloutInvites,
	countMemberRolloutTokensCreatedInWindow,
	createMemberRolloutToken,
	deleteUnusedMemberRolloutTokenForOwner,
	getMemberRolloutProgress,
	getMemberRolloutTargetById,
	getOldestMemberRolloutInWindow,
	hasUnusedMemberRolloutTokenForPair,
	MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW,
	MEMBER_ROLLOUT_WINDOW_DAYS,
	nextRolloutSlotAvailableAt
} from "$lib/server/member-rollout";
import {
	isMemberRolloutEmailConfigured,
	sendMemberRolloutActivationEmail
} from "$lib/server/send-member-rollout-activation-email";
import {
	canAccessMemberDirectoryAndStats,
	canTakeIbcTest,
	canViewMembersOnlyClubEvents,
	prospectMeetingCount,
	requiresIbcTest
} from "$lib/ibc-test";
import { and, asc, count, desc, eq, gte, isNotNull } from "drizzle-orm";
import { pendingMemberWhere } from "$lib/server/pending-members";
import {
	clearProspectMeetingDateSchema,
	createInvitationSchema,
	emailInvitationSchema,
	saveProspectMeetingDateSchema,
	sendMemberRolloutActivationSchema
} from "./action-schemas";

/** Matches dashboard upcoming-events query (explicit so `[]` branch doesn’t erase fields). */
type DashboardUpcomingEvent = Pick<
	Event,
	"id" | "title" | "description" | "event_date" | "location" | "members_only"
>;

function toDateInputValue(date: Date | null | undefined): string {
	if (!date) return "";
	const year = date.getUTCFullYear();
	const month = String(date.getUTCMonth() + 1).padStart(2, "0");
	const day = String(date.getUTCDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

function parseDateInput(value: FormDataEntryValue | null): Date | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	const parsed = new Date(`${trimmed}T00:00:00.000Z`);
	return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function isWednesday(date: Date): boolean {
	return date.getUTCDay() === 3;
}

function compareDateOnly(a: Date, b: Date): number {
	return a.getTime() - b.getTime();
}

function validateProspectMeetingDateSequence(
	slot: number,
	date: Date,
	existing: {
		meeting_1_date: Date | null;
		meeting_2_date: Date | null;
		meeting_3_date: Date | null;
	}
): string | null {
	if (!isWednesday(date)) {
		return "Prospect meeting dates must be Wednesdays.";
	}

	const previousDate =
		slot === 2 ? existing.meeting_1_date : slot === 3 ? existing.meeting_2_date : null;
	const nextDate =
		slot === 1 ? existing.meeting_2_date : slot === 2 ? existing.meeting_3_date : null;

	if (previousDate && compareDateOnly(date, previousDate) <= 0) {
		return `Meeting ${slot} must be later than Meeting ${slot - 1}.`;
	}

	if (nextDate && compareDateOnly(date, nextDate) >= 0) {
		return `Meeting ${slot} must be earlier than Meeting ${slot + 1}.`;
	}

	return null;
}

function validateProspectMeetingDateClear(
	slot: number,
	existing: {
		meeting_1_date: Date | null;
		meeting_2_date: Date | null;
		meeting_3_date: Date | null;
	}
): string | null {
	if (slot === 1 && (existing.meeting_2_date || existing.meeting_3_date)) {
		return "Clear Meeting 3 and Meeting 2 before clearing Meeting 1.";
	}
	if (slot === 2 && existing.meeting_3_date) {
		return "Clear Meeting 3 before clearing Meeting 2.";
	}
	return null;
}

async function getProspectMeetingState(userId: string) {
	const [user] = await db
		.select({
			meeting_1_date: users.meeting_1_date,
			meeting_2_date: users.meeting_2_date,
			meeting_3_date: users.meeting_3_date
		})
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);

	return user ?? { meeting_1_date: null, meeting_2_date: null, meeting_3_date: null };
}

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) {
		throw redirect(302, "/login");
	}

	const invitationYear = new Date().getUTCFullYear();
	const canAccessExclusiveFeatures = canAccessMemberDirectoryAndStats(locals.user);
	const meetingCount = prospectMeetingCount(locals.user);
	const canTakeTestNow = canTakeIbcTest(locals.user);
	const prospectGate =
		canAccessExclusiveFeatures || locals.user.test_passed != null
			? null
			: {
					active: true,
					meetingCount,
					meetingsRequired: 3,
					canTakeTestNow,
					requiresTest: requiresIbcTest(locals.user),
					meetingDates: [
						toDateInputValue(locals.user.meeting_1_date),
						toDateInputValue(locals.user.meeting_2_date),
						toDateInputValue(locals.user.meeting_3_date)
					]
				};

	const invitations = canAccessExclusiveFeatures
		? await getInvitationsByUser(locals.user.id, {
				limit: 3,
				year: invitationYear
			})
		: [];

	let pendingMembers:
		| { id: string; name: string; email: string | null; test_passed: Date }[]
		| undefined;
	let pendingMembersCount: number | undefined;
	if (locals.user.role === "admin") {
		const wherePending = pendingMemberWhere();

		const [countRow] = await db.select({ n: count() }).from(users).where(wherePending);
		pendingMembersCount = Number(countRow?.n ?? 0);

		const rows = await db
			.select({
				id: users.id,
				name: users.name,
				email: users.email,
				test_passed: users.test_passed
			})
			.from(users)
			.where(wherePending)
			.orderBy(desc(users.test_passed))
			.limit(3);

		pendingMembers = rows
			.filter((r) => r.test_passed != null)
			.map((r) => ({
				id: r.id,
				name: r.name,
				email: r.email,
				test_passed: r.test_passed as Date
			}));
	}

	if (dev && ibcDebugEnabled()) {
		console.log("[IBC-LOG] [dashboard] Page loaded", {
			userId: locals.user.id.slice(0, 5) + "...",
			invitationCount: invitations.length
		});
	}

	const canViewMemberEvents = canViewMembersOnlyClubEvents(locals.user);

	const cached = canAccessExclusiveFeatures ? await getDashboardClubStats(db) : null;
	const eventsThisYear = cached
		? canViewMemberEvents
			? cached.eventsThisYearMember
			: cached.eventsThisYearGuest
		: 0;
	const eventsThisMonth = cached
		? canViewMemberEvents
			? cached.eventsThisMonthMember
			: cached.eventsThisMonthGuest
		: 0;

	const startOfToday = clubNow();
	startOfToday.setUTCHours(0, 0, 0, 0);

	const membersOnlyVisibility = canViewMemberEvents ? undefined : eq(events.members_only, false);

	const upcomingEvents: DashboardUpcomingEvent[] = canAccessExclusiveFeatures
		? await db
				.select({
					id: events.id,
					title: events.title,
					description: events.description,
					event_date: events.event_date,
					location: events.location,
					members_only: events.members_only
				})
				.from(events)
				.where(
					and(
						eq(events.is_published, 1),
						isNotNull(events.event_date),
						gte(events.event_date, startOfToday),
						...(membersOnlyVisibility ? [membersOnlyVisibility] : [])
					)
				)
				.orderBy(asc(events.event_date))
				.limit(8)
		: [];

	let memberRollout:
		| {
				showCard: boolean;
				canSend: boolean;
				usedInWindow: number;
				remaining: number;
				maxPerWindow: number;
				windowDays: number;
				nextSlotAt: string | null;
				resendConfigured: boolean;
				eligibleInviter: boolean;
				progress: RolloutProgress;
		  }
		| undefined;

	if (canAccessPlatform(locals.user) && (locals.user.role === "admin" || locals.user.mbr != null)) {
		const eligibleInviter = canUserSendMemberRolloutInvites(locals.user);
		const usedInWindow = await countMemberRolloutTokensCreatedInWindow(locals.user.id);
		const remaining = Math.max(0, MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW - usedInWindow);
		let nextSlotAt: string | null = null;
		if (usedInWindow >= MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW) {
			const oldest = await getOldestMemberRolloutInWindow(locals.user.id);
			if (oldest) {
				nextSlotAt = nextRolloutSlotAvailableAt(oldest).toISOString();
			}
		}
		memberRollout = {
			showCard: true,
			canSend: eligibleInviter && remaining > 0,
			usedInWindow,
			remaining,
			maxPerWindow: MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW,
			windowDays: MEMBER_ROLLOUT_WINDOW_DAYS,
			nextSlotAt,
			resendConfigured: isMemberRolloutEmailConfigured(),
			eligibleInviter,
			progress: await getMemberRolloutProgress()
		};
	}

	return {
		user: locals.user,
		invitations,
		invitationYear,
		canAccessExclusiveFeatures,
		prospectGate,
		pendingMembers,
		pendingMembersCount,
		baseUrl: url.origin,
		resendInviteConfigured: isResendInviteConfigured(),
		upcomingEvents,
		clubStats: {
			totalMembers: cached?.totalMembers ?? 0,
			activeMembers: cached?.activeMembers ?? 0,
			eventsThisYear,
			eventsThisMonth,
			kegsConsumed: cached?.kegsConsumed ?? 0,
			membersJoinedThisMonth: cached?.membersJoinedThisMonth ?? 0,
			kegsAddedThisMonth: cached?.kegsAddedThisMonth ?? 0
		},
		memberRollout
	};
};

export const actions: Actions = {
	saveProspectMeetingDate: async ({ locals, request }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in to save prospect meetings" });
		}
		if (canAccessMemberDirectoryAndStats(locals.user)) {
			throw redirect(303, "/dashboard");
		}

		const formData = await request.formData();
		const parsed = saveProspectMeetingDateSchema.safeParse({
			slot: formData.get("slot"),
			meetingDate: formData.get("meetingDate")
		});
		if (!parsed.success) {
			return fail(400, {
				message: parsed.error.issues[0]?.message ?? "Invalid meeting date input"
			});
		}
		const { slot } = parsed.data;
		const date = parseDateInput(parsed.data.meetingDate);
		if (!date) {
			return fail(400, { message: "Pick a valid meeting date before saving." });
		}

		const existing = await getProspectMeetingState(locals.user.id);
		const validationError = validateProspectMeetingDateSequence(slot, date, existing);
		if (validationError) {
			return fail(400, { message: validationError });
		}

		const column =
			slot === 1 ? users.meeting_1_date : slot === 2 ? users.meeting_2_date : users.meeting_3_date;
		await db
			.update(users)
			.set({ [column.name]: date, updated_at: new Date() })
			.where(eq(users.id, locals.user.id));
		await refreshCachedUser(locals.user.id);

		throw redirect(303, "/dashboard#prospect-progress");
	},

	clearProspectMeetingDate: async ({ locals, request }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in to update prospect meetings" });
		}
		if (canAccessMemberDirectoryAndStats(locals.user)) {
			throw redirect(303, "/dashboard");
		}

		const formData = await request.formData();
		const parsed = clearProspectMeetingDateSchema.safeParse({
			slot: formData.get("slot")
		});
		if (!parsed.success) {
			return fail(400, { message: parsed.error.issues[0]?.message ?? "Invalid meeting slot" });
		}
		const { slot } = parsed.data;

		const existing = await getProspectMeetingState(locals.user.id);
		const validationError = validateProspectMeetingDateClear(slot, existing);
		if (validationError) {
			return fail(400, { message: validationError });
		}

		const column =
			slot === 1 ? users.meeting_1_date : slot === 2 ? users.meeting_2_date : users.meeting_3_date;
		await db
			.update(users)
			.set({ [column.name]: null, updated_at: new Date() })
			.where(eq(users.id, locals.user.id));
		await refreshCachedUser(locals.user.id);

		throw redirect(303, "/dashboard#prospect-progress");
	},

	createInvitation: async ({ locals, request, url }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in to create invitations" });
		}

		const formData = await request.formData();
		const parsed = createInvitationSchema.safeParse({
			inviteName: formData.get("inviteName"),
			recipientEmail: formData.get("recipientEmail")
		});
		if (!parsed.success) {
			return fail(400, { message: parsed.error.issues[0]?.message ?? "Invalid invite name." });
		}
		const { inviteName, recipientEmail } = parsed.data;

		if (locals.user.role !== "member" && locals.user.role !== "admin") {
			if (requiresIbcTest(locals.user)) {
				return fail(403, {
					message:
						"You must be an accepted member with a member number before you can create invitation links. An admin will review your profile after you pass the test."
				});
			}
			return fail(403, {
				message:
					"You must be an accepted member with a member number before you can create invitation links. You’ve passed the IBC test — an admin will assign your member number when you’re accepted."
			});
		}
		if (requiresIbcTest(locals.user)) {
			return fail(403, {
				message:
					"You must pass the official IBC test before creating invitation links. Please visit the test page to complete it."
			});
		}
		if (locals.user.role === "member" && locals.user.mbr == null) {
			return fail(403, {
				message:
					"You must have a member number assigned before creating invitation links. An admin will assign it once your membership is finalized."
			});
		}

		const createdInWindow = await getInvitationCountInWindow(
			locals.user.id,
			INVITATION_LIMIT_WINDOW_DAYS
		);
		if (locals.user.role === "member" && createdInWindow >= INVITATION_MEMBER_WEEKLY_LIMIT) {
			return fail(429, {
				message: `You’ve reached your ${INVITATION_MEMBER_WEEKLY_LIMIT} invite limit for the last ${INVITATION_LIMIT_WINDOW_DAYS} days.`
			});
		}

		if (!isResendInviteConfigured()) {
			return fail(503, {
				message:
					"Invitation emails require Resend. Set RESEND_API_KEY and RESEND_FROM_EMAIL for this environment."
			});
		}

		try {
			const invitation = await createInvitationToken(
				locals.user.id,
				inviteName,
				locals.user.name,
				7
			);

			const inviteUrl = `${url.origin}/invite/${invitation.token}`;
			const sent = await sendInvitationLinkEmail({
				invitationId: invitation.id,
				to: recipientEmail,
				inviteUrl,
				inviteLabel: inviteName,
				inviterName: locals.user.name
			});

			if (!sent.ok) {
				await deleteUnusedInvitationForOwner(invitation.token, locals.user.id);
				return fail(502, {
					message:
						sent.message ?? "The email could not be sent. Check Resend configuration and try again."
				});
			}

			return {
				success: true,
				invitation
			};
		} catch (error) {
			console.error("Failed to create invitation", error);
			return fail(500, { message: "Could not create invite right now. Please try again." });
		}
	},

	emailInvitation: async ({ locals, request, url }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in" });
		}

		const formData = await request.formData();
		const parsed = emailInvitationSchema.safeParse({
			token: formData.get("token"),
			recipientEmail: formData.get("recipientEmail")
		});
		if (!parsed.success) {
			return fail(400, {
				message: parsed.error.issues[0]?.message ?? "Invalid input."
			});
		}

		const invitation = await getSendableInvitationForUser(parsed.data.token, locals.user.id);
		if (!invitation) {
			return fail(400, {
				message: "That invitation isn’t available or you don’t own it."
			});
		}

		if (!isResendInviteConfigured()) {
			return fail(503, {
				message: "Email sending isn’t configured. Add RESEND_API_KEY and RESEND_FROM_EMAIL."
			});
		}

		const inviteUrl = `${url.origin}/invite/${invitation.token}`;
		const inviteLabel = invitation.invite_name?.trim() || "Prospect";
		const sent = await sendInvitationLinkEmail({
			invitationId: invitation.id,
			to: parsed.data.recipientEmail,
			inviteUrl,
			inviteLabel,
			inviterName: locals.user.name
		});

		if (!sent.ok) {
			return fail(502, { message: sent.message ?? "Could not send email." });
		}

		return { success: true, emailSent: true };
	},

	sendMemberRolloutActivation: async ({ locals, request, url }) => {
		if (!locals.user) {
			return fail(401, { message: "Must be logged in." });
		}
		if (!canAccessPlatform(locals.user)) {
			return fail(403, { message: "Your website account isn’t active yet." });
		}
		if (!canUserSendMemberRolloutInvites(locals.user)) {
			return fail(403, {
				message:
					"After your first successful website login you’ll be able to send member rollout invitations (admins can send immediately)."
			});
		}

		const formData = await request.formData();
		const parsed = sendMemberRolloutActivationSchema.safeParse({
			targetUserId: formData.get("targetUserId")
		});
		if (!parsed.success) {
			return fail(400, {
				message: parsed.error.issues[0]?.message ?? "Invalid request."
			});
		}

		const usedInWindow = await countMemberRolloutTokensCreatedInWindow(locals.user.id);
		if (usedInWindow >= MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW) {
			return fail(429, {
				message: `You’ve reached the member rollout limit (${MEMBER_ROLLOUT_MAX_PER_ROLLING_WINDOW} sends per ${MEMBER_ROLLOUT_WINDOW_DAYS} days).`
			});
		}

		const target = await getMemberRolloutTargetById(parsed.data.targetUserId, locals.user.id);
		if (!target?.email?.trim()) {
			return fail(400, {
				message:
					"That member isn’t eligible for a rollout email (needs member number, no first login yet, not deceased, with email on file)."
			});
		}

		if (await hasUnusedMemberRolloutTokenForPair(locals.user.id, target.id)) {
			return fail(400, {
				message: "You already have an unused rollout activation link for this member."
			});
		}

		if (!isMemberRolloutEmailConfigured()) {
			return fail(503, {
				message:
					"Email isn’t configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL for this environment."
			});
		}

		try {
			const row = await createMemberRolloutToken(locals.user.id, target.id, target.email);
			const activationUrl = `${url.origin}/member-rollout/activate/${row.token}`;
			const sent = await sendMemberRolloutActivationEmail({
				memberRolloutRowId: row.id,
				to: target.email.trim(),
				recipientName: target.name,
				invitingMemberName: locals.user.name,
				activationUrl
			});

			if (!sent.ok) {
				await deleteUnusedMemberRolloutTokenForOwner(row.token, locals.user.id);
				return fail(502, {
					message: sent.message ?? "The rollout email could not be sent."
				});
			}

			return { success: true };
		} catch (error) {
			console.error("sendMemberRolloutActivation", error);
			return fail(500, { message: "Could not send rollout email right now." });
		}
	}
};
