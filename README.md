# Staffline

Staff scheduling for a single tutoring center. Directors manage weekly drafts, shift coverage, swaps and time off. Instructors see published schedules and can update availability. Includes light and dark themes.

## Deploy on Vercel

1. Create a dedicated Supabase project. Run [the migration](supabase/migrations/001_staffline.sql) in its SQL editor. Keep email confirmation enabled. The table is accessible through the server only.
2. Import this repository into Vercel with the Next.js preset. Configure the following environment variables in the project's production settings before deploying. Use separate test credentials for previews.
   - NEXT_PUBLIC_SUPABASE_URL, the project API URL
   - NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, the project's publishable key
   - SUPABASE_SECRET_KEY, server-only secret key, stored as sensitive
   - STAFFLINE_DIRECTOR_EMAIL, the initial director's email, stored server-side
3. Set the production URL in Supabase Authentication URL Configuration as the Site URL and an allowed redirect. Configure production SMTP before inviting staff.
4. The designated director creates and verifies an account first, then signs in to initialize an empty center. Add instructors under Staff with their email addresses. Staff can create and confirm their accounts or request a sign-in link. An authenticated account without an active roster entry cannot read the schedule.
5. Test with a second account before using real schedules. Publishing the code does not import any previous deployment's data.

## Development

Use Node 22.13 or newer. Run `npm ci`, put test environment variables in .env.local, and run `npm run dev`. Allow the local development URL in your test project's Auth settings. Run `npm test` for simulated authorization checks and `npm run build` for a production build.

## Code

- app/page.tsx and app/globals.css contain the scheduling interface.
- app/session.tsx handles browser sign-in. app/access.ts verifies tokens and active membership on the server.
- app/api/state/route.ts enforces permissions and uses optimistic revision checks for a single JSON workspace row.
- app/model.ts provides date and conflict calculations.

Keep private keys, staff records and schedules out of this public repository.
