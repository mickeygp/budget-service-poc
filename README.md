# Budget Service POC

Clickable prototype of the Budget Service. It runs entirely in the browser with sample data: there is no backend, database or sign-in, and everything resets on refresh.

## Run

```sh
npm install
npm run dev
```

`npm run build` writes the static site to `dist/`.

## Code

- `src/BudgetApp.jsx`: sample data, state and business rules
- `src/View.jsx`: screens
- `src/styles.css`: shared styles

Use **View as** at the top right to switch roles. It only simulates permissions; it is not access control.
