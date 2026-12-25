# OpsPulse Smart Roster

[Open the public demo](https://smart-roster-system-orpin.vercel.app/)

Start with January 2027. The app generates a month of shifts for 32 staff across 4 pods and 20 brands. Inspect coverage, try the absence scenarios, edit shifts and export CSV. Coverage gaps are shown for review.

## Run locally

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev`. For a production check run `npm run build` and `npm run preview`.

Without both Supabase variables the app uses a browser-local demo. The sample snapshot in src/lib/demo.json comes from the two SQL scripts in supabase/. Changes are private to that browser profile and origin. Clear the smart-roster:demo:v1 local storage key and reload to reset. Demo mode handles the UI's data operations without enforcing all Postgres constraints or syncing users.

## Deploy on Vercel

Import the repository with the Vite preset, project root at the repository root, build command `npm run build` and output directory `dist`. Leave the Supabase settings unset for the isolated public demo.

For shared test data, use a fresh disposable Supabase project. Run supabase/01_schema.sql then supabase/02_seed.sql in the SQL editor. The seed truncates existing records. The provided policies allow anonymous reads and writes. Restrict access before using real data.

Copy .env.example to .env.local for local development. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in that file or in Vercel project environment variables and rebuild. Use only a publishable or anonymous key, never a service role key.
