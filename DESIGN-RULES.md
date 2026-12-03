# Dashboard design rules

These rules keep every role dashboard looking like one calm, professional product.
Building blocks live in `src/components/dashboard/DashboardKit.tsx`.

## Colour

- **Neutral by default.** Cards are white (`bg-card`) with a 1px `border`. Page is `bg-background`.
- **Teal (`primary`) is for action and selection only**: primary buttons, the active tab or nav item, focus rings, links.
- **Status colours carry meaning, never decoration.** Use the semantic names, not raw Tailwind hues:
  - `success` (done, paid, normal), `warning` (waiting too long, unpaid, low stock), `critical` (urgent, abnormal, out of stock, error), `info` (in progress).
  - Soft badge: `<Badge variant="success|warning|critical|info|neutral">`.
  - Text: `text-warning`, tint: `bg-warning/10`, border: `border-warning/30`.
- **Do not use** raw palette hues such as `amber-*`, `emerald-*`, `blue-*`, `purple-*`, `indigo-*`, `cyan-*`, `sky-*`, `teal-*`, `rose-*`, `pink-*`, `orange-*`, `fuchsia-*`, `violet-*`, `lime-*`, `green-*`, `red-*`, `yellow-*`. Use `slate-*` only where a token does not fit; prefer `foreground`, `muted-foreground`, `muted`, `border`.
- No gradients, no coloured icon boxes, no tinted "hero" cards. Icons are `text-muted-foreground` unless they signal a status.
- A count of zero is never coloured. Only colour a number when it needs attention now.

## Type

- Smallest text is `text-xs` (12px). No `text-[9px]`, `text-[10px]`, `text-[11px]`.
- Labels are sentence case ("Awaiting payment"), not UPPERCASE with letter spacing. Exception: table column headers may use `text-xs font-medium text-muted-foreground` (still not uppercase).
- Weights: `font-medium` for labels and row titles, `font-semibold` for headings and numbers. No `font-bold` on body copy, never `font-black` or `font-extrabold`.
- Numbers and money use `tabular-nums`.

## Layout

- Stat row: `<StatGrid>` of `<StatTile>`, 4 to 6 tiles. A tile is label + number (+ optional hint). Clickable tiles filter or navigate.
- Content blocks: `<Panel title description? count? actions?>`; lists inside use `flush` and `<ListRow>`.
- Empty lists: `<EmptyState>` with a short title and one line of help.
- Corners `rounded-lg` for cards, `rounded-md` for controls. Shadows: none on cards (border only); `shadow-lg` only on popovers and dialogs.
- Spacing: `space-y-4` or `gap-4` between blocks, `p-4` inside cards.
- One search per screen. The header has the global patient search; a page may add a "Filter…" box that filters only the list on screen.

## Copy

- Panel titles are 1 to 4 words. Descriptions are optional and one short line.
- Write for clinical staff, not developers: avoid integration names (LIS, CAF, tenant, sync, API) in clinical headings unless the person must act on them. Admin and settings pages may name them.
- No emoji in UI text.
- Buttons are verbs: "Collect fee", "Call next patient", "Dispense".
