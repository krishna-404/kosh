# ui-mui — the Kosh design system

Everything visual that more than one screen needs lives here. The app
(`apps/frontend`) composes it and adds no styling of its own.

## Layers

```
src/theme/
  tokens.ts        The ONLY file with colour literals, shadows and font names.
                   Light + dark sets; names mirror the design canvas's CSS variables.
  palette.ts       tokens → MUI palette (standard slots + the `kosh` slot)
  typography.ts    Sora (titles, headline figures) · Figtree (body) · Inter (amounts)
  components.ts    MUI component overrides: buttons, inputs, cards, dialogs, chips…
  theme.ts         createTheme: both schemes as CSS variables
  theme.types.ts   module augmentation (palette.kosh, hero Paper, extra variants)
  ThemeProvider.tsx  <KoshThemeProvider>, useThemeMode(), useLiteralPalette()
src/kosh/          The kit: presentational components. No data fetching, no routing.
src/format/        money / percent / date / person helpers (unit tested)
src/<mui group>/   Thin MUI re-exports, one component per file
```

## Rules

- **Colours**: scheme-dependent colours are read through the theme —
  `sx={(theme) => ({ color: theme.vars.palette.kosh.ink2 })}` — never from
  `tokens.ts` directly and never as literals. Fixed measures (`radii`, `sizes`,
  `avatarColors`) may be imported from `tokens.ts` inside this package.
- **One look per concept**: a level is always a `LevelBadge`, a person a
  `HolderAvatar`, an amount a `Money`, an explanation an `InfoButton` (ⓘ: a
  drawer from the right, from the bottom on a phone; `InfoPart` for its example and working), what went in against what came of it
  `BalanceBars` (with `versus`, the same money elsewhere as a third bar), one whole cut into parts `SplitBar`, results over
  time as columns up and down `ColumnBars`, a change `BeforeAfter`, value over time `LineChart` (money put in
  or taken out as its `pins`, a period picked on it through `onSelectRange`). If a second look appears, fix the kit.
- **`LineChart` keeps its rules** (header of `kosh/LineChart.tsx`): pointer, touch and keyboard reach the same
  readout, every number (pins too) is in its table, a pin's direction is its shape. Its sums — where a date
  falls, which pins group, which days a drag covered — are pure in `line-chart-geometry.ts`, tested there.
- **A size of 1 in `sx` is 100%**: MUI reads a bare number up to 1 for a
  width or height as a fraction (`minHeight: 1` is 100%). Write `"1px"`.
- **The hero card re-points tokens** (`Paper variant="hero"`): children use the
  same components as anywhere else and come out lime/pale-green on deep green.
- **Kit components take content, not data models**: props are names, amounts
  and nodes — not API objects — so the kit never depends on `zod-schemas`.
- **Accessibility is part of the component**: 44px targets, visible focus,
  labels for icon-only buttons, `aria-pressed` on chips, dialogs labelled by
  their title. Decorative marks are `aria-hidden`.
- **Adding a component**: add it here, add it to the gallery
  (`apps/frontend/src/modules/kit/pages/Kit.page.tsx`), then use it.
- Files in `kosh/` are `.tsx`, in `format/` `.ts` (the package `exports` map
  resolves types by extension). Use relative imports inside this package.
- After changing this package run `yarn workspace @connected-repo/ui-mui build`
  — the app consumes `dist/`.

`yarn lint:design` (repo root) enforces the colour, font and import rules.
