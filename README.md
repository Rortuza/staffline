# Staffline

A single-center staff scheduler with a weekly roster, draft publishing, recurring shifts, coverage offers, shift swaps, availability, time off and manager approvals. Light and dark themes follow device preferences until changed.

## Run locally

Install Node.js 22.13 or later and npm. From the repository root, run the following commands on first setup.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_tidy_old_lace.sql
npm run dev
```

Open the loopback address printed by the development server. Choose Sign in for the local test identity. Use fictional data for testing. On subsequent runs use `npm run dev` and skip the initial migration.

## Architecture

- React and TypeScript UI in `app/page.tsx`
- Scheduling and conflict checks in `app/model.ts`
- Server-side role checks and updates in `app/api/state/route.ts`
- Cloudflare D1 schema and migrations in `db/` and `drizzle/`

## Hosting and access

This independent source export excludes the live project ID, database, credentials and deployment history. Pushing commits to GitHub does not update the hosted app. GitHub Pages cannot run the server or D1 database.

Production currently depends on ChatGPT Sites for authenticated identity headers. Before hosting elsewhere, replace that integration with verified server-side authentication, explicitly provision the first director and connect a supported database. Never trust public request headers to identify staff. The existing first-use flow assumes an owner-only deployment. Keep real schedules, employee details and secrets out of this public repository.

See FRAMEWORK.md for additional framework notes.
