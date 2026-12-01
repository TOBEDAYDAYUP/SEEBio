# SEEBIO

A Next.js biopharmaceutical research workspace with a public homepage, linked company, asset, disease and trial records, clinical catalysts, screening, comparison, and quantitative market scenarios.

## Run locally

Requires Node.js 22 or later. Run `npm ci` and `npm run dev`. The homepage is at `/` and the research workspace is at `/workspace`. Use `npm run check` for TypeScript validation, `npm run build` for the server deployment, and `npm start` to serve that build.

## Research data

The example release contains six fictional commercial-stage issuers. Its trial sources, financial statements, security prices, intellectual property schedules, patient counts and scenario inputs are constructed. The four historical prevalence points per disease are individually labeled in the chart. A scenario range expresses sensitivity to assumptions.

The validated catalog and asynchronous provider interface are in `lib/research.ts`. The homepage, research workspace, and API read the selected server provider in `lib/provider.ts`. Set `SEEBIO_CATALOG_ID` to load an administrator-published demonstration snapshot from the Supabase `research_catalogs` table. The JSON catalog is available at `/api/research`. Supplemental illustrative financial schedules and dated clinical evidence are in `lib/financials.ts` and `lib/clinical.ts`. Replacing fixtures with verified research requires record-level sourcing, licensed data where applicable, and corresponding changes to the demonstration-specific assumptions and labels.

## Accounts and persistence

Guest access works without credentials. The browser stores watched companies, saved record references, saved screens, selected catalyst reminders and display preferences. Reminders appear in the workspace.

For Supabase accounts, set the two public Supabase variables in `.env.example`, configure email confirmation and allow the site's `/sign-in` callback. The account page supports sign-up, email/password login, password recovery, password changes and sign-out. Enable Google in Supabase and set `NEXT_PUBLIC_GOOGLE_AUTH=true` to display OAuth login. Apply `database/schema.sql` to the intended project to enable private, row-level-secured research notes.

## Research interpretation

Evidence lookup runs locally. On the Next.js server deployment, signed-in users can also request an interpretation from an OpenAI-compatible chat provider. Set the server-only key and model in `.env.example` and enable the public UI flag. Requests to `/api/interpret` validate the user's access token. The source records remain linked in the workspace.

## Deployment

Vercel can build the repository with the Next.js preset. Set `SITE_ORIGIN` to the deployment origin for sharing metadata. The private Sites demonstration uses `npm run site` to export the public frontend and catalog to `out/`. It runs with example records and local persistence. The Next.js interpretation route requires server hosting.
