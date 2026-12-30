# Feature list

What the Island Beer Club site does today, based on the code in `src/`. Update this file when a
feature is added, changed, or removed.

## Who can use what

| Role               | How you get it                                           | Access                                                                     |
| ------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------- |
| Visitor            | No account                                               | Public pages                                                               |
| Prospect (`guest`) | Signs up from a member's invitation link                 | Dashboard with meeting progress, public events, own settings, the test     |
| Member (`member`)  | An admin assigns a member number, or creates the profile | Prospect access plus directory, invitations, Beer Log, live stats, contact |
| Admin (`admin`)    | An admin sets the role on the member edit page           | Everything, including member, event, stats, and test management            |

Non-admins also need an active website account (`account_active`) to sign in.

## Public site

- **Home** (`/`): club story, founders, how to join, and site tips.
- **History** (`/history`): club history and key milestones.
- **Founders Day** (`/founders-day`): the tradition, 2013 and 2014 celebrations with videos and
  poems, plus the Knox poem and original script pages.
- **Members** (`/members`): three member counts, read from the database when the site is built.
- **Events** (`/events`): upcoming and past public events, read when the site is built.
- **IBC Stats** (`/stats`): beer totals and keg credits, read when the site is built. Surnames are
  removed before the page is made.
- **Fun** (`/fun`): word, quote, and history event of the day; beer trivia; a term-matching game.
- **Gallery** (`/gallery`): travel photos with a full-size carousel. Titles and dates come from the
  file names in `static/banner-travel/`.
- **Reference pages**: beer styles (`/styles`), Science Corner (`/science`), Foo Dogs (`/foodog`),
  and links (`/links`).
- **Light and dark themes** and a mobile menu.

## Accounts and sign-in

- Sign in with email or username. Sessions last 30 days and renew with use.
- Forgot password: emails a one-hour reset link, at most one every 15 minutes per account. The
  response never reveals whether an account exists. A reset signs the user out everywhere.
- Settings (`/settings`): edit name, phone, address, bio, hobbies, and likes; add or remove a
  profile photo; change password.

## Becoming a member

1. **Invitation.** A member emails a prospect a one-time signup link that expires after 7 days.
   Members can create 3 every 7 days; admins have no limit.
2. **Signup.** The prospect registers at `/invite/[token]`. The inviter is recorded as sponsor.
3. **Three meetings.** The prospect logs three meeting dates on the dashboard. They must be
   Wednesdays, in order.
4. **IBC Official Test** (`/test`). Unlocks after the third meeting is logged. Passing takes 100%,
   and a failed attempt shows the correct answers and explanations.
5. **Acceptance.** An admin assigns a member number and rung-in date. The prospect becomes a member
   and gets a welcome email.

## Member area

- **Dashboard** (`/dashboard`): member, keg, and event totals, upcoming events, and recent invitations.
- **Member directory** (`/dashboard/members`): search by name, email, username, or member number,
  with paging.
- **Member profiles** (`/members/[id]`): photo, bio, sponsor, and membership dates. Phone and address
  are not shown.
- **Invitations** (`/dashboard/invitations`): copy a link, track each prospect's progress, and delete
  expired invitations.
- **Existing-member rollout**: search for a member who has never signed in and email them an
  activation link, valid for 14 days. Each sender gets 4 every 4 days.
- **Events** (`/dashboard/events`): live list, including members-only events.
- **Beer Log** (`/dashboard/beer-log`): post a beer with a 1–5 rating and an optional brewery and
  note, cheers other members' posts, and see the month's top five. Limited to 20 posts in 24 hours.
  Authors and admins can delete posts.
- **Live stats** (`/dashboard/stats`): current beer totals and top and bottom keg credits.
- **Contact** (`/dashboard/contact`): emails the club, with basic spam checks.

## Admin tools

- **Members**: create, edit, or delete a profile; replace its photo; change role, member number,
  dates, and deceased status; email a password reset link.
- **Prospects** (`/dashboard/pending-members`): accept people who passed the test.
- **Events** (`/admin/events`): create, edit, delete, publish or unpublish, mark members-only, and
  add an image.
- **Club stats** (`/admin/stats`): who buys the next keg, beer totals, latest keg, and members joined
  by year, with names for each year.
- **Beer consumed and keg credits** (`/admin/stats/beer-consumed`, `/admin/stats/keg-credits`): add,
  edit, and delete records. The next keg falls to the living member with the fewest credits.
- **Test questions** (`/admin/test-questions`): add, edit, reorder, turn off, or delete questions. At
  least one must stay active.

## Behind the scenes

- Redis caching for sessions, directory searches, and stats; the site falls back to the database if
  Redis is unavailable.
- Automatic rebuilds: changing public events, keg stats, or anything that moves a member count calls
  a Vercel deploy hook (`EVENTS_DEPLOY_HOOK_URL`), so public pages update without visitors ever using
  the database. See `DEPLOYMENT.md`.
- Email through Resend, image storage through UploadThing, and hosting and analytics on Vercel.
- An offline [profile reconciliation dry run](profile-reconciliation.md).

## Visible but not working yet

- **IBC Movie**: the menu links to `/movie`, but that page does not exist.
- **Search box in the member area header**: disabled, marked "Search coming soon".
- **Notifications bell in the member area header**: does nothing when clicked.
- **"Did You Know?" figures on `/fun`**: fixed numbers in the page, not club data.
