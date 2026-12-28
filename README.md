# Staffline

Staff scheduling for multiple tutoring centers. Directors manage weekly drafts, shift coverage, swaps and time off. Instructors see published schedules and can update availability. Includes light and dark themes.

## Deploy on Vercel

1. Create a dedicated Supabase project. Apply all SQL files in supabase/migrations in order. Insert one row into staffline_director with id 1 and the lowercase director email in the SQL editor. Keep email confirmation enabled. The table is accessible through the server only.
2. Import this repository into Vercel with the Next.js preset. Configure the following environment variables in the project's production settings before deploying. Use separate test credentials for previews.
   - NEXT_PUBLIC_SUPABASE_URL, the project API URL
   - NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, the project's publishable key
3. Set the production URL in Supabase Authentication URL Configuration as the Site URL and an allowed redirect. Configure production SMTP before inviting staff.
4. The designated director creates and verifies an account first, then signs in to initialize an empty center. Add instructors under Staff with their email addresses. Staff can create and confirm their accounts or request a sign-in link. An authenticated account without an active roster entry cannot read the schedule.
5. Test with a second account before using real schedules. Publishing the code does not import any previous deployment's data.

## Development

Use Node 22.13 or newer. Run `npm ci`, put test environment variables in .env.local, and run `npm run dev`. Allow the local development URL in your test project's Auth settings. Run `npm test` for simulated authorization checks and `npm run build` for a production build.

## Code

- app/page.tsx and app/globals.css contain the scheduling interface.
- app/session.tsx handles browser sign-in. supabase/functions/staffline/access.ts verifies tokens and active membership on the server.
- app/api/state/route.ts forwards requests to the Supabase function. Its handlers.ts enforces permissions and uses optimistic revision checks for one JSON workspace row per center.
- app/model.ts provides date and conflict calculations.

Keep private keys, staff records and schedules out of this public repository.

## Server deployment

Deploy the Supabase function before using the Vercel frontend. Run `node supabase/bundle.mjs` to emit the JSON array of files for Supabase deploy_edge_function. Use the name staffline and entrypoint index.ts. The function checks the bearer token with Auth getUser before accessing the database. It uses built-in Supabase server environment variables. The Vercel app only needs the two public settings listed above. No service key belongs in Vercel or the browser. Redeploy the function after changing the handlers, access checks or shared model.

## Multiple centers

The founding director can open Settings and create a center. Each new center starts with only its designated director. The creator has no automatic access. Host managers can add a verified email under Staff with the Pickup only role. Visitors see only offered times and their own approved shifts. All pickups require host approval. Use the center picker to switch, then add staff to that center by verified email. Roles, shifts, time off, availability and requests stay local to each roster. Conflict checks cover only the selected center. Center names must be unique. Existing installations with migrations 001 and 002 should apply only 003 before deploying the updated function.

## Staff profiles and schedule email

Apply migration 004 before deploying the updated function. Verified roster members complete one private profile across centers on first sign-in. The roster name stays under center management.

For the free pilot set BREVO_API_KEY and STAFFLINE_FROM_EMAIL in Supabase Edge Function secrets. Use a verified Brevo sender email. This sends only a generic update and center sign-in link per recipient. If BREVO_API_KEY is absent, RESEND_API_KEY with a verified Resend domain enables detailed summaries instead. Never put credentials in the repository or client environment. Update the schedule link in handlers.ts when changing production domains.

Publishing or approving a reassignment sends one private summary per affected profile with alerts enabled. Delivery is attempted after the schedule saves. A warning means staff may need manual follow-up. Failed or unconfigured deliveries are not queued for replay. Run npm test for mocked delivery and role checks.

## Staffline Plus pilot

CDs and ACDs can open Staffline Plus. Try sample center runs a local simulation with fictional data. To test the pilot, open Monday in Pulse, adjust the time slider, change the student count and simulate an absence under What if. Compare Forecast before and after adding a proposed draft in Build week. Exit demo to discard the sample. Real student records are outside this release.

For your own center, add weekly staffing targets and skills in Setup. Each interval counts people scheduled for the full half hour. Enter staff availability before generating or simulating coverage. Only CDs can view and edit real hourly rates. Reports use scheduled time and current base rates only. Exported CSVs may contain pay information.

Generation is a gap-filling heuristic. It favors contiguous additions, subject coverage and preferred hours. It can leave gaps and create short shifts. Inspect drafts for conflicts before publishing. Cross-center checks compare changed shifts against published hours using matching active staff email addresses at pickup, approval and publication. These are pre-save checks and cannot guarantee exclusion during concurrent changes in different centers.

## Mathnasium appointment calendar

Apply migrations 006 and 007 and deploy the Edge Function before the web release. In Assignments, a CD enters the ID of an authorized appointment calendar, prepares the private connection and copies its script into a private Google Apps Script project. Run installStaffline once under the Google account with calendar detail access. It reads the current Eastern week and next three on Calendar changes and every 15 minutes as backup. Realtime sends only a center ID and timestamp. Visible tabs refetch through the authenticated endpoint on changes and every minute, deferring while editing. Run stopStaffline and disconnect in Staffline to remove the connection. Never share the generated script or put it in source control.

One timed event per session uses the title format Avery Smith - Trevor. The script sends a short student label, instructor name, opaque identifier, date and times. All-day events are ignored. Nonmatching titles, overnight appointments and sessions ending after 11:30 PM are skipped. A successful sync replaces the four-week data set. An inactive connection retains its last snapshot until disconnected, but student lists are hidden from instructors after one hour without a successful sync.

CDs and ACDs review suggestions against published shifts and publish each day. Instructors only see their own published sessions. Check shared names manually. A time, title or instructor change requires review. A pickup does not transfer the original student list. Optional demand targets in Assignments use peak simultaneous sessions per half hour and preserve higher manual targets.
