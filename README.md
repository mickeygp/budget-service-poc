# Budget Service POC

Clickable prototype of the Budget Service. It runs entirely in the browser with sample data: there is no backend, database or sign-in, and everything resets on refresh.

## Run

```sh
bun install
bun run dev
```

Open http://localhost:3000. `bun run build` makes the production build and `bun run start` serves it.

## Code

- `src/app/`: Next.js App Router entry (layout, fonts and the single page)
- `src/BudgetApp.jsx`: sample data, state and business rules
- `src/View.jsx`: screens
- `src/styles.css`: shared styles

Use **View as** at the top right to switch roles. It only simulates permissions; it is not access control.
