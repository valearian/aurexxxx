# AGENTS.md

## Project overview

A single-page "recon console" style dashboard, visually cloned from a reference
site's dark hacker-console aesthetic. It is a design demo: all search/results
data is synthetic and generated client-side; there is no backend, database, or
external API integration.

## Tech stack

- TanStack Start (React 19, TanStack Router v1)
- Vite 7
- Tailwind CSS 4 (used only for a couple of layout utilities; the console theme
  itself lives in a dedicated stylesheet)
- lucide-react for icons

## Key files

- `src/routes/__root.tsx` — HTML shell, Google Fonts (Inter + JetBrains Mono),
  page title
- `src/routes/index.tsx` — the entire console: sidebar nav (3 views), hero,
  search form with type filters, mock results list, auth modal, pricing modal,
  toast, mouse-tracked spotlight effect
- `src/styles.css` — the console design system: CSS custom properties for
  colors, background orbs/grid/noise layers, sidebar, forms, result cards,
  modals, pricing cards

## Conventions / non-obvious decisions

- All "search" results (`buildDemoResults` in `index.tsx`) are deterministic,
  synthetic placeholders — not real breach/leak data and not fetched from any
  service. Keep it that way; do not wire this up to a real data-broker or
  credential-lookup API.
- The visual design intentionally mirrors CSS custom properties named after the
  reference site (`--accent`, `--bg-elev`, etc.) to keep the color system easy
  to tweak globally.
- Scrollbars are hidden globally (`::-webkit-scrollbar { display: none }`) to
  match the reference site's chrome-less look — content still scrolls, it's a
  cosmetic choice.
- No server functions, database, or blob storage are used — there is no
  persistent state in this project.
