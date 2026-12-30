# procureApp POC

Clickable prototype of procureApp with sample data: Project, Process (purchase request, order and goods receipt) and Budget (the Budget Service). The data is stored in Postgres (Supabase), and every business rule runs in the database.

There is no sign-in: **everyone who can open the page can change the data**. Use sample data only. **Reset sample data** at the top of the page restores the original data for everyone.

## Run

```sh
bun install
bun run dev
```

Open http://localhost:3000. Without any configuration the app uses a local Postgres stored in `.pglite/`, so Docker is not needed. A change in `supabase/migrations` starts a new local database with fresh sample data.

- `bun run test`: database and server tests, in memory
- `bun run build`: production build. `bun run start` serves it and needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`

## Code

- `supabase/migrations/`: tables, business rules and sample data
- `docs/db-contract.md`: every database function, its rules and its errors
- `src/server/`: the only code that talks to the database, called through Server Actions
- `src/app/`: Next.js App Router entry (layout, fonts and the single page)
- `src/BudgetApp.jsx`: screen state and the view model
- `src/View.jsx`: screens
- `src/styles.css`: shared styles

Use **View as** at the top right to switch roles. It only simulates permissions; it is not access control.

## Deploy

1. Create a Supabase project, for example in Singapore, close to the `sin1` region in `vercel.json`.
2. Send the database to it:

   ```sh
   bunx supabase login
   bunx supabase link
   bunx supabase db push --remote --include-seed
   ```

   The seed replaces all data with the sample data.

3. In Vercel, set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` as in `.env.example`. The secret key belongs on the server only; never give it a `NEXT_PUBLIC_` name.
4. Deploy.

## Test on a local Supabase

With Docker running, `bunx supabase start` prints the URL and keys. `tests/supabase/concurrency.test.js` then checks requests that arrive at the same time.
