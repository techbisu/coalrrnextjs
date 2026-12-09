# UI Design System — Semantic Tokens & Rules

> Authoritative reference for COALRR's UI token system (Tailwind v4 CSS-first, `src/app/globals.css`).
> This supersedes the color/typography sections of `design-system/coalrr/MASTER.md`, which are stale.

## Token architecture

All tokens are CSS variables defined in `:root` (light) and `.dark`, exposed to Tailwind via
`@theme inline` in `globals.css`. **Never use raw palette classes** (`bg-amber-600`, `text-emerald-700`,
`border-rose-300`, …) — they are banned application-wide.

### primary = brand (the shadcn alias)

`--primary` / `--primary-foreground` / `--ring` / `--sidebar-primary` are set to the **same amber**
as the `brand` tokens in both themes. Every `bg-primary`-style shadcn primitive (badges, checkbox,
switch, progress, active tabs) is therefore brand-colored automatically. Don't fork them to
another hue.

### App shell (EnterpriseShell)

Topbar (`h-14`): menu button (**all** breakpoints — toggles sidebar visibility), logo/title,
then right-aligned: compact language select → theme toggle → notifications → **user dropdown**
(avatar + name trigger; identity header, Profile, Sign out). No horizontal module nav in the
topbar — the sidebar is the single source of navigation.

- **Sidebar toggle** works at every width. Preference persists in `localStorage`
  (`coalrr.sidebar_hidden`) via `useSyncExternalStore` (hydration-safe: SSR always renders the
  sidebar visible, the stored value applies after mount).
- **Menubar below topbar** (when sidebar hidden): slim `h-11` horizontal bar with three
  `DropdownMenu` sections — Overview / Lifecycle Modules / Administration (`t('nav.overview')`,
  `t('nav.lifecycle')`, `t('nav.administration')`, seeded en+hi). Animated with
  `animate-in fade-in slide-in-from-top-2`; `prefers-reduced-motion` disables it globally.
- **Menubar responsiveness**: below `xl`, triggers are 44px-tall touch targets with `scroll-snap`
  and edge-fade gradients signalling horizontal scroll; below 420px, domain labels collapse to
  icon-only chips (accessible names kept via `aria-label`/`title`); at `xl+` full labels fit without
  scrolling. Below `md`, the standalone theme toggle moves into the account menu (a `md:hidden`
  "Toggle dark mode" item) to keep the topbar on one row.
- **Fullwidth content**: with the sidebar hidden, `main` drops the `max-w-7xl` cap
  (`max-w-none`); standard padding is kept for readability.

### Dark mode

- Provider: `src/providers/ThemeProvider.tsx` (next-themes, `attribute="class"`, default `light`,
  mounted in the root layout). Toggle: Sun/Moon button in the EnterpriseShell topbar
  (`t('theme.toggle')`, seeded in the `common` module, en+hi).
- Every component and view must look correct in **both** themes. Never hardcode `text-white` /
  `bg-white` — use `background`/`card`/`popover`/`foreground` tokens that flip automatically.
- Test surface changes in dark mode before merging UI changes.

### Brand accent — COALRR amber (the ONE interactive accent)

| Class | Use |
|-------|-----|
| `bg-brand text-brand-foreground` | Primary buttons, CTAs |
| `bg-brand-soft text-brand-soft-foreground` | Active nav item, brand-tinted chips |
| `text-brand` / `text-brand-foreground-strong` | Links, emphasis text |
| `border-brand-ring` / `ring-brand-ring` | Brand focus/hover borders |
| `border-brand-soft-ring` | Soft brand card borders |

### Status tokens — severity only, never decoration

| Class | Use |
|-------|-----|
| `success` / `success-solid` / `success-soft` (+ `-foreground`) | Healthy/completed/approved |
| `warning` / `warning-solid` / `warning-soft` | Caution/pending/at-risk |
| `destructive` / `destructive-soft` | Errors/rejected/blocked |
| `info` / `info-solid` / `info-soft` | Neutral information |

Every status token has `bg-`, `text-`, `border-`, and `ring-` variants. Soft variants are for
tinted surfaces, `solid` for filled badges. Same value = same color; never color a "normal" state.

> **Never use a numbered status scale.** `bg-success-600`, `text-warning-700`, `border-info-500/30`, `bg-destructive-50`,
> `text-info-strong`, `border-brand-600`, … do **not** exist in this theme: Tailwind v4 resolves `bg-<name>` strictly
> against `--color-<name>`, so those utilities are silently dropped and emit **no CSS** (invisible text, colourless
> badges, no selection ring). The only valid status utilities are `success` / `success-solid` / `success-soft`
> (+ `-foreground`, `-soft-foreground`), the same for `warning` and `info`, plus `destructive` / `destructive-soft`
> (+ `-soft-foreground`). See DEC-62 in `.agent-memory/decisions.md`; the workflow surface was repaired on
> 2026-12-07, occurrences elsewhere are still pending the same sweep.

## Rules (enforced by review)

1. **One accent:** amber `brand` for all primary CTAs and active nav. Emerald/green is NOT a
   CTA color — it marks healthy *status* only.
2. **No raw palette classes:** use tokens above. `slate-*` → `muted`/`muted-foreground`/`border`.
3. **No emoji as UI icons:** lucide icons in `currentColor` only (`Check`, `Lock`, `Clock`,
   `CheckCircle2`, `XCircle`, …).
4. **Typography floor:** nothing below `text-xs` (12px). `text-[9px]/[10px]/[11px]` are banned.
5. **Control heights:** `h-9` standard (44px touch target on mobile), `h-10`/`h-11` large.
   No `h-7`/`h-8` interactive elements.
6. **Nested radius:** inside a `rounded-lg` card, children use `rounded-md`; don't repeat the
   container radius.
7. **Responsive tab bars:** fixed `grid-cols-4/5` TabsLists are banned on mobile — use
   `flex w-full overflow-x-auto sm:grid sm:grid-cols-N`.
8. **Tables:** raw `<table>` must be wrapped in `overflow-x-auto` (shadcn `<Table>` self-wraps).
9. **Reduced motion:** globals.css forces near-zero animation durations under
   `prefers-reduced-motion: reduce`. Don't add `animate-pulse` to status badges.
10. **Navigation:** components must use `router.push()` (Next.js App Router), never
    `window.history.pushState`. Route targets must exist as real pages.
11. **Safe areas:** sticky header uses `pt-[env(safe-area-inset-top)]`; root layout sets
    `viewportFit: cover`.
12. **No internals leakage:** tech-stack/architecture details stay out of citizen-facing chrome.

## Component conventions

- `data-slot` attributes on primitives; `cn()` for class merging; named exports.
- **Docs module** (`/docs`): sidebar, header, TOC, markdown viewer, search modal, and landing
  page are fully token-based (no raw `bg-white`/`slate-*`); links and active states use `brand`
  tones (never green); NOTE/TIP callouts map to `info` severity; the search dialog uses the
  `popover` surface; the sidebar auto-expands the active doc's folders and scrolls the active
  link into view on route change; code blocks render on the `muted` surface.
- **Shell menubar** (sidebar hidden): `Overview` + 5 domain dropdowns from
  `NAV_GROUPS` (`Land Acquisition` M01–M02, `Citizen & Census` M03/M06,
  `Possession & Payment` M05/M08, `Compensation & RR Payroll` M04/M07,
  `Employment` M09–M10) + `Administration`. Groups are derived from
  `NAV_ITEMS` by permission, labels seeded module-wise (`nav.<group>`, en+hi);
- `Button` default variant = brand amber. Destructive variant for destructive actions; `outline`
  has a visible `border-border` + `bg-card` surface (never white-on-white).
- `Badge` variants: `default` (primary/brand), `success`/`warning`/`info`/`brand` (soft status),
  `destructive`, `secondary`, `outline`. Use them instead of ad-hoc tinted spans.
- `Alert` variants: `default`, `destructive`, `success`, `warning`, `info` (soft tinted surfaces
  with matching borders; icon inherits the variant color).
- `Toast` variants: `default` (elevated `bg-popover` — visible on any surface), `success`,
  `destructive`.
- `StateBadge` is the single status-color map (`DEFAULT_STATE_META`) — extend it, don't fork it.
- Shared `DataTable` (search, sort, pagination, server-side mode) is the standard list component.
- Loading: every route group has `loading.tsx`; global `not-found.tsx` and `global-error.tsx` exist.
- Fonts: Geist Sans/Mono via `next/font` (`--font-geist-sans`, `--font-geist-mono`).

## Baseline status (Sept 2026 remediation)

- Typecheck: clean for touched code (pre-existing Prisma `nominee_pool`/`employment_application`
  seed/type errors remain, tracked in docs/db-audit-report.md).
- Lint: clean for the remediation's flagged files (views classify as a `view` boundaries element;
  the setState-in-effect patterns were refactored).
- Tests: 380/382 pass; the 2 failures are pre-existing DB-credential-dependent integration tests.
