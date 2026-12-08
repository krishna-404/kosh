# Frontend Agent Guidelines (AGENTS.md)

## 1. Blueprint
**Intent**: Online-only web client for Kosh. Every read and write is an oRPC call;
the browser keeps no application data.
**Core Stack**: React 19, Vite 7, React Router 7, TanStack Query + oRPC, MUI,
Better Auth, Sentry.

**Key Architectures**:
- **Server is the source of truth**: portfolio figures are computed on the backend
  over the full ledger. There is no local database, no web worker, no sync
  protocol and no offline write queue. Do not add one.
- **Session**: `authLoader` (`src/utils/auth.loader.ts`) fetches the Better Auth
  session for every authenticated route and redirects to `/auth` when there is
  none. Pages read it with `useSessionInfo()`.
- **Access is decided on the server**: every list the client gets is already
  limited to accounts the signed-in person can see, each with their level
  (`view` / `edit` / `owner`). The client sends no team or tenant id; it only
  hides actions the level does not allow.
- **Corporate actions are decided centrally**: account screens only show them
  (`corporateActions.forAccount`) and offer no apply/record/undo. Kosh's
  reviewers decide on the desk at `/superadmin/actions` — see
  `src/modules/superadmin/AGENTS.md`.
- **PWA shell**: the service worker (see `src/sw/AGENTS.md`) exists for install,
  updates and push notifications only.
- **Device, install and updates** (ported from MyPropInfo, ADR-019):
  - `lib/device/` — `device-env.ts` is the one detector (platform, standalone,
    the iPhone pairing signature); `useDeviceReport` (in `AppShell`) tells
    `devices.report` on start, on return after an hour and on a permission
    change; `useDeviceHere` reads what this device may be offered.
  - `utils/install-prompt.ts` (imported first in `main.tsx`) catches
    `beforeinstallprompt` and picks the install guide for this browser;
    `components/pwa/PwaInstallSheet` offers the install (`<pwa-install>`
    dialog where it covers the browser, the steps sheet elsewhere), 48h after
    it was last shown or closed here, never where installed; on an iPhone it
    asks "what happened?" once (`InstallBlockerSheet`). Every step goes to
    `devices.recordInstallTry`.
  - `lib/asks/` — "Not now" per account (3/7/14/30 days); granted is per device.
    `lib/permissions/` — iPhone push installs first, elsewhere the permission
    comes first and the install is offered after. `lib/push/use-push-switch`
    is the one way push is turned on or off (`PushAsk`, the profile).
  - `lib/app-update/` — checks every 30 min, on return and on reconnect; a new
    version goes in on its own when nothing is in hand (`UpdateBanner` says so);
    a 426 `UPDATE_REQUIRED` takes it or shows `UpdateRequiredScreen`; error
    screens offer `RecoveryActions` (Reload to the latest, Reset app); `/reset`
    (`public/reset.html`) works even when the app cannot start.

---

## 2. Decision Records
| ID | Title | Status | Description |
|---|---|---|---|
| [ADR-F07] | Online-only client | Accepted | No Dexie/IndexedDB, Comlink workers, OPFS or sync engine. Supersedes ADR-F01–F06 (worker proxies, per-user Dexie DB, pull-delta sync, wave-1 anchor, active-team header, OPFS uploads). |
| [ADR-F08] | Server state via TanStack Query | Accepted | Use `orpc.<router>.<proc>.queryOptions()` / `mutationOptions()`; invalidate the affected queries on mutation success. No hand-rolled caches. |

---

## 3. Technical Guidelines

### Module Structure
```
src/
├── modules/<module>/
│   ├── pages/
│   ├── components/
│   └── <module>.router.tsx
├── components/                 # app shell (layout/), notifications, PWA
├── copy/                       # the wording board as code: nav, empty states
├── configs/nav.config.tsx      # the destinations, once
├── sw/                         # service worker (see src/sw/AGENTS.md)
└── utils/
    ├── auth.loader.ts          # session gate for authenticated routes
    ├── orpc.client.ts          # RPC link (cookies, CSRF header)
    └── orpc.tanstack.client.ts # TanStack Query bindings
```

### Data Access
```tsx
import { orpc } from "@frontend/utils/orpc.tanstack.client";

const { data } = useQuery(orpc.portfolio.listAccounts.queryOptions());
const create = useMutation(orpc.portfolio.createPerson.mutationOptions());
```

### Offline Behaviour
`OfflineBanner` tells the user the app needs a connection. Nothing is queued:
a request made while offline simply fails and the user retries.

### Design system (read before building any screen)
The look of Kosh lives in `packages/ui-mui`, in four layers (see
`packages/ui-mui/AGENTS.md` and `docs/kosh/06-build-plan.md` §2):

1. **Tokens** — `theme/tokens.ts`, the only file with colours, shadows, fonts.
2. **Theme** — MUI theme with light + dark as CSS variables; component overrides.
3. **Kit** — `kosh/*`: `LevelBadge`, `HolderAvatar`, `BrokerMark`, `Money`,
   `Percent`, `Tag`, `Banner`, `SectionCard`, `HeroCard`, `Stat`, `RowItem`,
   `EmptyState`, `FilterChips`, `Segmented`, `ResponsiveDialog`, `ConfirmDialog`,
   bars, `useSnack`, icons by meaning (`IconOwner`, not "a key").
4. **App** — pages compose kit components and call oRPC. Nothing else.

Rules, enforced by `yarn lint:design` (blocking in CI):
- No colour literal, `rgb()` or font family in `apps/frontend`. Use
  `theme.vars.palette.kosh.*` in `sx` callbacks, or a kit component.
- No direct `@mui/*` import in `apps/frontend`; import through
  `@connected-repo/ui-mui/...`. Add a re-export there if one is missing.
- Need something the kit lacks? Add it to the kit and to the `/kit` gallery
  (`src/modules/kit`), then use it. Do not restyle MUI in a page.
- Every routed screen is a `<Page title=…>` (`components/layout/Page.tsx`): it
  sets the h1 on desktop, the app-bar title on a phone, and the tab title.
  Its Back (at the left of the bar at the top of every page on a computer,
  `DeskBar`, which also holds the header; in the app bar on a phone; the
  installed app has no browser Back) returns to the page it was opened from in
  this tab, past tabs and filters changed on it (`use-back.ts`, `back.trail.ts`),
  else up to `back`; a page opened afresh with no `back` has none. Scroll is kept
  per visit to a page (`scroll.key.ts`): a page opened anew starts at the top.
- Amounts and rates go through `<Money>` / `<Percent>`; never format by hand.
- Say what happened with `useSnack()` (or `notify()` outside React).
- Words follow `docs/kosh/07-voice.md` (read it before writing any) and come
  from `src/copy/*` — "Can view", "Can edit", "Owner", "person",
  "remove"; never role, tenant, grant, revoke, user. Money terms keep their
  proper names (XIRR, Sharpe ratio, ex-date, STT, script), each with an ⓘ.
- What a figure or word means goes in an ⓘ beside it — `<Explain {...INFO.x} />`
  (`modules/money/components/Explain.tsx`, notes in `copy/info.copy.ts`) — and
  only where a person would ask. A note is plain words for someone new to
  investing: what it is, a small worked example (its sums checked), the page's
  own figures where they help, and how Kosh works it out. No "how it's worked
  out" pages or cards. A note's `here` may be sentences and a drawing worked on
  the person's own figures (`account/tabs/returns/RideNotes.tsx` for the ride
  figures), and `parts` add the same figure for the benchmarks.
- Over what time, compared with what and which kinds count is one setting per
  person (ADR-036), set in the header (`modules/money/view/ViewBar.tsx`, the period a menu in `PeriodPicker.tsx`, shown
  by `AppShell` on money pages) and read with `useView()` / `useSpan()`
  (`modules/money/view.queries.ts`). No page has its own period control: the money
  hooks take a span with no default, so every caller passes `useSpan()`. A tab
  that only lists records over every date hides the header (`RECORD_TABS`).
  The address carries only the scope (`?in=`).
  Holdings, Sold and a script's page follow it: a script's return is
  `returnOf`, its plain change over the window said "in total" (never a yearly
  rate; XIRR only where a screen names it), the baseline's `baselineReturnOf`. The header says since when
  and stays in sight (`ViewBar` pinned on a computer; `ViewLine`, one line,
  once it scrolls away on a phone), so captions name only the baseline;
  `windowWords` (`holdings/holdings.utils.ts`; null over the whole history)
  is for sentences that stand away from it.
- Holdings' tabs (`?show=`): all, ahead, behind, sold, and periods — every
  script's gap to the main baseline over 1D–5Y side by side, the ones turning
  weaker first (`holdings/periods.utils.ts`, ADR-038). `/sectors` adds up what
  is held by sector (`money.sectors`). `/profit-and-loss` (`pages/ProfitLoss.page.tsx`,
  cards in `modules/money/pnl/`, words in `copy/pnl.copy.ts`, ADR-039) says what was
  made or lost and of what, by sector and by script; F&O's card only with the header's
  F&O kind on. The Overview's "How the money moved" links to it (`MoneyMoved`'s `pnlPath`). "Each share" / "By sector" (`sectors/GroupSwitch.tsx`,
  remembered on the device by `use-by-sector.ts`) puts Holdings' rows and the Periods
  grid under their sectors (`sectors/sector_groups.utils.ts`); a sector's line against its
  index and the baseline is `SectorAgainst`. A gap in points with its word is `Gap`
  (`modules/money/components/Gap.tsx`).
- The Overview and an account's Returns tab compare with the same money in one card
  (`account/tabs/returns/SameMoneyCard.tsx`): the chart, a line per baseline (would
  be, a year, the gap as a bar and in rupees) and, inside it, how the money moved
  (`MoneyMoved` with `inside`). A script's price chart (`holdings/PriceCard.tsx`) draws the main
  baseline from the same price and pins each buy, add and sale (up for money in,
  down for out) and each split, bonus or merger (a diamond: `ChartPin.event`) from
  its history (`price_pins.utils.ts`); dividends are not pinned. The ahead/behind lists follow it, each ending in
  "See all N", a link to Holdings' matching tab (`standingSearch`).
- Comparisons are against the person's main baseline: the server puts it
  first in `benchmarks`; words take its name from `useBaseline()`
  (`modules/money/baseline.queries.ts`), so copy that says "ahead of" takes it
  as an argument. Never write NIFTY into a sentence.
- F&O has its own card (`modules/money/overview/FnoCard.tsx`, words in
  `copy/fno.copy.ts`; ADR-032): rupees only, never a percentage of its own.
  With the header's F&O kind on beside equity and commodity (`fnoInReturn`)
  the return already counts it (`moved.fnoGain`, a source of what was made)
  and the card says so; beside one kind only, the card adds shares and F&O in
  rupees. The card has no switch of its own; the header's note says which.
  With the F&O kind off nothing names F&O on a money page: the card is not
  shown, and cash moved to or from F&O is in put in / taken out (ADR-040).
  Whose an account's cash is, is the About card's "Cash in it"
  (`account/tabs/returns/CashForFact.tsx`, owners change it). Which files to download from a broker, and where, is
  `copy/download-guide.copy.ts` (a broker Kosh reads gets an entry, its
  files tagged with the plan's `kind` and what its site does with dates);
  "What Kosh still needs" (`HistoryCard`, words in `copy/history.copy.ts`)
  shows the server's plan and leads the Statements tab while a file is missing.

### UI Standards
- **Motion**: 200–300ms transitions; honours reduced-motion (handled by the theme).
- **Imports**: Direct imports only (NO barrel exports).
- **Responsive**: `xs` for phone, `md`+ for desktop. Touch targets min 44px.
- **Shell**: sidebar on desktop, app bar + four bottom tabs on a phone
  (`components/layout/AppShell.tsx`); destinations are declared once in
  `configs/nav.config.tsx`.

### Testing
- **E2E**: Playwright tests are state-dependent. Use conditional logic.
- **Unit**: vitest (`src/**/*.test.ts`) for pure logic.
