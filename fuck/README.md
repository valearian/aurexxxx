# Aurex Recon Console (Design Demo)

A single-page dashboard that recreates the dark, "hacker console" visual style of a
reference OSINT-style site: sidebar navigation, glowing red accent, blurred
background orbs, a subtle mouse-tracked spotlight, and a search console with type
filters and a results feed.

This is a **design/UI clone only**. The search forms return synthetic, hard-coded
demo data — there is no backend, no data source, and no real lookup of any kind.
Auth and pricing modals are visual only and are not wired to real accounts or
payments.

## Tech stack

- TanStack Start (React 19, TanStack Router)
- Vite 7
- Tailwind CSS 4 (plus a dedicated custom stylesheet for the console theme)
- lucide-react icons

## Running locally

```bash
npm install
npm run dev
```

The app runs at `http://localhost:3000` (or via `netlify dev` for full Netlify
platform emulation).

## Structure

- `src/routes/__root.tsx` — document shell, fonts, page title
- `src/routes/index.tsx` — the entire console UI (sidebar, search views, modals)
- `src/styles.css` — the console design system (CSS variables, layout, components)
