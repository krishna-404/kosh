# Kosh — Build Plan (whole app, in shippable phases)

Status: **the working plan** (2026-11-15). It turns the milestones in [05-roadmap.md](./05-roadmap.md) into nine phases that each end with something a family can use, and fixes the architecture every phase builds on. The design it implements is the Claude Design canvas "Kosh — accounts, people and sharing" (27 boards: identity, wording, rules, money screens, people-and-access screens, states).

## 0. Where we start

Already built and tested (draft PR [krishna-404/kosh#21](https://github.com/krishna-404/kosh/pull/21)):

| Piece | State |
|---|---|
| Online-only app shell, Better Auth logins, Novu, pg-tbus jobs | working |
| Access model: grants per account or per holder, `view`/`edit`/`owner`, enforced in two layers | working, 15 tests |
| Zerodha tradebook + ledger import: preview, atomic apply, undo | backend only, 7 tests |
| `finance-math` (XIRR, TWR, risk), `corporate-actions` (purpose parser, apply, replay, reconcile), `broker-parsers` (Zerodha) | libraries, 138 tests, not yet wired to a screen |
| Screens | login, a placeholder dashboard, profile |

Data feeds, checked from the build machine on 2026-11-15:

| Need | Source | Result |
|---|---|---|
| Daily share prices | NSE bhavcopy archive (old format 2012 → Jul 2024, UDiFF format since) | works, both formats carry ISIN |
| Splits, bonuses, dividends | NSE corporate-actions API on `www.nseindia.in`, by date range and by symbol, back to at least 2017 | works |
| Fund NAVs | AMFI `NAVAll.txt` (today, ISIN → scheme code) and `api.mfapi.in` (full history per scheme) | works |
| NIFTY 50 with dividends | NIFTY TRI endpoint | **closed** (redirects to a login) → use the NAV of a NIFTY 50 index fund instead |
| Gold | — | use the NAV of a gold fund |
| BSE prices | BSE's daily price file on `www.bseindia.com` (old `EQ_ISINCODE` zip, UDiFF CSV since 2024), asked for as Kosh | works → prices shares NSE does not list (ADR-029) |
| BSE corporate actions | BSE API (`api.bseindia.com`) | **closed** (403) → mergers of BSE-only shares are read from holdings swaps and NSE's notices of the other company; bonuses and splits from a broker's share credit with BSE's daily closes (owner, ADR-025) |
| Mergers | NSE's company announcements on `www.nseindia.in` (record date for the scheme, trading suspended for it, allotment under it) | works → a holdings swap counts on NSE's notice (ADR-025) |

## 1. Rules that hold in every phase

1. **A phase ships.** It ends with build, type-check, unit and backend tests and Playwright green, screenshots checked against the design boards, docs updated in the same commits, and a push. Nothing half-wired is left visible: a screen whose data comes in a later phase shows an honest empty state, never a made-up number.
2. **The server decides and computes.** Access is checked on the server for every call (table scopes + explicit level checks); every figure is computed on the server from the ledger. The client only renders, and hides actions the level does not allow.
3. **Every new endpoint gets an access test**: an account the caller cannot see answers *not found*; a viewer cannot change anything; fees and sharing are owner-only.
4. **Contracts first.** Each endpoint's input and output is a zod schema in `packages/zod-schemas/src/kosh/`; the backend returns it, the frontend reads its type. Money and quantities cross the wire as decimal strings.
5. **Layer discipline** (unchanged from [01-architecture.md](./01-architecture.md) §3): raw rows are never edited, every interpretation is an event that can be undone, derived tables are rebuilt and never hand-written.
6. **Fixtures.** Parsers land with fixtures. Real statements never enter the repo (it is public); fixtures are anonymized or synthetic and say which.
7. **Words.** UI text follows the design's wording board ("Can view", "Can edit", "Owner", "person", "remove" — never role, tenant, grant, revoke, user). Level labels and shared phrases live in one copy module.

## 2. Design system architecture

Four layers, each allowed to know only the one below it.

```
packages/ui-mui/src/
  theme/
    tokens.ts        1. TOKENS — the only file with hex values. Light and dark sets:
                        surfaces, lines, ink, accent, sun/mint/coral/sky/lilac (+ soft),
                        pos/neg, benchmark series colours, hero, shadows, radii, font stacks.
    palette.ts       2. THEME — tokens → MUI `colorSchemes` (light + dark, CSS variables),
    typography.ts       custom palette slots (sun, mint, coral, sky, lilac, hero, series),
    components.ts       typography (Sora headings, Figtree body, Inter tabular numbers),
    theme.ts            component overrides (pill buttons 44/52, cards r20, dialogs r26,
    theme.types.ts      inputs 48 r14, chips, toggles, menus, snackbars, alerts→banners).
    ThemeProvider.tsx   System / light / dark, remembered per device.
  kosh/              3. KIT — presentational components. No data fetching, no routing.
    LevelBadge  HolderAvatar  BrokerMark  Money  Percent  Delta  Tag  Banner
    SectionCard  HeroCard  Stat  RowItem  EmptyState  SpotIcon  PageHeader
    FilterChips  Segmented  ResponsiveDialog (dialog on desktop, sheet on phone)
    ConfirmDialog  ProgressTrack  DivergingBar  CompareBar  LineCompareChart  KoshMark
  format/            money (Indian grouping, lakh/crore), percent, dates — unit tested.
apps/frontend/src/
  components/layout/ 4. APP — AppShell: sidebar (252px) on desktop, bottom tabs on phone.
  modules/<area>/       Pages compose kit components and call oRPC. Nothing else.
  copy/                 The wording board as code.
```

Guards so it stays that way:
- `yarn lint:design` (blocking in CI) fails on a hex colour, an `rgb()` or a font family anywhere outside `theme/tokens.ts`, and on a direct `@mui/*` import in `apps/frontend` (the app reaches MUI only through `ui-mui`). Scheme-dependent colours are read from the theme (`theme.vars.palette.kosh.*`); fixed measures (radii, sizes, avatar pastels) may be imported from `tokens.ts` inside `ui-mui`.
- A `/kit` route (dev and test builds only) renders every kit component. An e2e test opens it in both themes, fails on any console error, and attaches a full-page picture of each to the test report — the reference for reviewing a change to a shared component. (No pixel comparison: font rendering differs between machines and would make it flaky.)
- Fonts are self-hosted (`@fontsource-variable/*`), not fetched from Google, so the installed app and strict CSPs work.
- Charts: one line chart built on `@mui/x-charts` and themed from the tokens; bars and tracks are plain styled boxes.

## 3. Backend architecture additions

**Modules** (as mapped in [01-architecture.md](./01-architecture.md) §2): `portfolio` (exists) · `imports` (exists, grows an adapter registry) · `questions` · `activity` · `market-data` · `instruments` · `metrics` · `corporate-actions` · `dividends` · `fees`.

**Derived data.** One structure carries the weight: a day-by-day series per account — what it held, what that was worth at each day's close (carried forward where a day had no price, and counted when it had to be), its cash, and the money in and out. It is built by replaying the account's live trades, applied splits and bonuses, dividends and ledger, and is **kept in memory, not in a table**: each account has a `ledger_version` bumped by any import, undo, answer, corporate action, dividend or fee change, the market has a `prices_version`, and a series is thrown away the moment either moves. (The first plan had an `account_daily` table rebuilt by a queue; measuring showed the replay is fast enough — the demo family of three accounts over 3½ years answers a cold query in well under a second and a warm one in about 40 ms — so there is nothing to keep in step and nothing that can go stale. A table can be added behind the same function if measurements at ten accounts × ten years ask for it.) Every metric for any selection — one account, a holder, a group, everything — is a sum over these series plus that selection's external cash flows.

**One selection rule.** Every money endpoint takes a selection (`everything` | group | holder | account) and resolves it against the accounts the caller can see. Transfers between two accounts inside the selection cancel; a transfer with one leg outside is external for that selection ([03-metrics-spec.md](./03-metrics-spec.md) §1).

**Reference data.** Every feed pull is stored verbatim (`provider_payloads`) and parsed from there, so prices can be re-derived without downloading again. `price_bars` holds daily closes for *tracked* instruments only — anything held by any account, plus the benchmarks; tracking a new instrument backfills it from the stored payloads. Jobs: bhavcopy and AMFI daily after market close, corporate actions daily, a backfill job per newly tracked instrument, all rate-limited.

**Uploaded statements** are stored verbatim in Postgres next to their batch (not S3), so every row stays traceable to its file with no extra infrastructure.

## 4. The phases

Sizes are relative (S/M/L/XL), not dates.

**Where each stands** (kept current as phases land):

| Phase | Server | Screens |
|---|---|---|
| 1 Design system and shell | — | shipped |
| 2 People, accounts, sharing | shipped (invites emailed through Novu: SES is connected) | shipped (adding someone who will use Kosh asks for their address and goes straight on to the invite) |
| 3 Statements in, ledger out | shipped (Zerodha tradebook, ledger, holdings and Tax P&L, as CSV or as Console's XLSX; Console's ledger writes four decimals, so a balance may drift by two of its last place; each file's own dates are kept, so a quiet year counts as covered; a Tax P&L's sales of shares count until a tradebook covers their days, ADR-037) | shipped (a Zerodha account's upload area lists the four files, where Console keeps each and how much to download; "What Kosh still needs" leads the Statements tab while a file is missing — year by year, and exactly which file and dates to download next; a file uploaded twice says which dates it covers and what is still needed) |
| 4 Prices, valuations, returns | shipped; what trading cost by kind (brokerage, STT, stamp duty, exchange and SEBI fees, GST, demat charges), financial year and share — a broker's bill split by the rates on the day where it lists no parts (Dhan's per-fill charges are not kept yet); one share's whole history; how the selection and each script held moved lately — the latest day, week, month, quarter and year to date — against the baseline over the same days, weakest script first (ADR-035); what selling did, judged twice and apart (while held: the shares each sale took against the same money in the baseline; after the sale: the same shares kept, through later splits, bonuses, mergers and dividends, against what the money went into — the same person's later buys — and against the baseline); profit and loss over the header's period, each script's gain split into sales (oldest shares first, a share held at the start costing its value then), dividends and the change in value of what is held, by sector and by script, adding up to what the Overview calls made (ADR-039) | shipped (Overview, Holdings with a Sold tab — while held against the baseline; after the sale the switch and the baseline against keeping; in total and for each script — one script with everything that happened to it, the account page, groups compared, what-if, "What trading cost" and "Recent moves" on the Overview; a Profit and loss page — what made it up, by sector, where money was lost and where it was made — linked from "How the money moved") |
| 5 Corporate actions | shipped, **decided centrally** (ADR-025): splits, bonuses, consolidations, mergers and demergers count only when two sources agree, one of them the market (NSE's announcement, its prices on the ex-date, the new ISIN); a broker's share credits and holdings statements are the second voice (the announcement plus a broker's records of it done is enough; brokers' records alone never are, and a settled holdings statement that disagrees holds an action back); the rest waits for a superadmin. A share swapped for another company's in a holdings statement (a merger NSE's feed does not carry — Dr. Agarwal's Eye Hospital into Dr. Agarwal's Health Care at 23:2) is read with the ratio its counts imply and counts on its own once NSE's notice of the scheme falls when the old share stopped trading, unless the two shares' closes contradict the ratio; without one it goes to them. Holdings stay whole shares. The superadmins are emailed when a data source or job stops working, and once a day with everything waiting on them (ADR-027). Duplicate instruments for one share are folded; BSE-only shares named from Dhan's public list of shares and priced from BSE's daily files (ADR-029). Checked against every NSE announcement from Dec 2023 to Dec 2026 (7,222): all but 2 dividends read, REIT/InvIT distributions split into income and capital paid back, consolidations, bonuses in preference shares, shares cancelled under insolvency (entered by a reviewer). Not yet: BSE's own feed (its servers refuse automated reads), a holder's own credits (IPO allotment, gift, transfer in) recorded with their cost | shipped (a read-only list per account — counted or "being checked"; the reviewers' desk at `/superadmin/actions`) |
| 6 Dividends and fees | shipped (dividends from the exchange's feed × holdings, counted as announced on the ex-date (ADR-026), the bank receipt recorded beside it; four fee shapes; every return before and after fees) | shipped (Dividends under an account's Cash flows, with what reached the bank and any difference to follow up; the fund manager's fee under How it's worked out; "after fees" beside every return) |
| 7 More brokers, mutual funds, CAS | Kosh's own layout for an account at any broker is shipped. **Dhan is read from Dhan's own API** (holdings, trades, ledger; login with the holder's API key; [04-data-ingestion.md](./04-data-ingestion.md) §1.6) — its parsing and ledger rules checked against a real Dhan account's 11 years of answers; the login has been run end to end on a real account. Dhan's login lasts about a day; when it runs out without renewal, or Dhan refuses it, the account's owners are asked to log in again (bell, push and email, once per login). F&O and commodity fills are left out (F&O's money comes from the ledger, ADR-032); mutual funds, SLBM and the gold vault are not in Dhan's API. Groww and CAS readers, and Dhan's downloaded files, are not started — each needs a real sample file | shipped (the layout is offered in the upload area; "Connected to Dhan" on a Dhan account's Statements tab, with a running sync shown step by step — the part, the dates being read, what was found so far) |
| 4b F&O, kept apart (ADR-032) | shipped (Zerodha: each F&O day's net from the ledger, which is what F&O added to or took from the money; what made it up — each contract and the charges by kind — from the Tax P&L, one per financial year, checked against the ledger to the rupee. The shares' return, gains and baseline leave it out: while F&O trades (30 days after an F&O line) the account's cash is its margin, otherwise the shares' own, and the net of what moved between the two counts as taken out or put in, with nothing naming F&O while its kind is off (ADR-040; the owner can say the cash is always one or the other) — unless the header's F&O kind is on with equity and commodity, when the account's return, gains and baseline count it as the statements show it) | shipped (an F&O card on the Overview and an account's Returns tab — the result in rupees, each year, each underlying, its charges; the header's F&O kind, off unless the person turns it on, counts F&O in the return beside equity and commodity, and adds the two in rupees beside one kind only; everything on the card follows the header's period). Dhan's F&O is read from its ledger the same way (its F&O-segment bills), without a breakdown: Dhan gives no tax report and fills can't show expiries. Currency and commodity segments are not read |
| 7b Things entered by hand | shipped: an account with an asset kind (bond, gold bond, fixed deposit, property, something else) holds what its people enter — money in, money out, interest or rent paid, its value on a day — and its return, holdings line and baseline comparison come from those (metrics spec §4b). Not yet: gold bonds and listed bonds priced from NSE when a tradebook carries them | shipped ("Something else you own" in Add an account; an Entries tab; one line in Holdings with the day its value was entered) |
| 8 Foreign shares and crypto | not started — see below | — |
| 9 Hardening | done so far: Kosh's own app icons; snackbars announced over dialogs; feed freshness on Profile; a note to the others when a statement leaves questions; browser tests of sharing and of the statement flow; a request limiter that no longer refuses a page's own burst; an independent security review, with its findings fixed; uploaded statements and kept broker answers sealed at rest in the app; notices for questions and sharing (bell, push, and email for shares). An accessibility pass (axe over every main screen, desktop and phone: no findings left; keyboard and screen-reader use not yet tried by a person). A data-feed view for Kosh's team at `/superadmin/feeds`: every source and job, failing first with its last error and when it last worked, how far NSE, BSE and fund prices have come in, held shares with no price, and the corporate actions waiting. Installed-app polish: the page runs under an iPhone's home bar and notch with the shell padding itself (`viewport-fit=cover`), the Home Screen name and full-screen mode on iPhones, a stable app `id`, a description and category, long-press shortcuts to Overview, Holdings and Accounts, no tap flash, and no rubber band or second browser pull under Kosh's own pull to refresh. Left for the owner: whether to remove the unused template surface (API keys, subscriptions, files/CDN); widening the formatter's file patterns (it reformats the whole repository) | — |

**Phase 8 is waiting on a choice of price sources.** Checked from the build machine in November 2026: daily USD→INR reference rates are freely available (frankfurter.dev, ECB rates); a free daily-price source for US shares was not reachable (Stooq refused the connection); CoinGecko's free tier serves only the last 365 days of crypto history, which is not enough to work out a return over a holding's life. The currency layer (instrument and account currency, daily FX, a return split into "in its own currency" and "from the rupee") can be built on the FX source alone, but without prices for the holdings themselves the result would value everything at its last trade price — so it has not been started. What is needed: which sources to use for US shares and for crypto (a paid plan, a broker's own export of prices, or another feed), and the day-end cut-off for markets that never close.

Departures from the text below, decided while building: derived data is held in memory rather than in an `account_daily` table (§3); Zerodha's dividend statement is not imported (no sample to build against) — dividends come from the exchange's announcements, are counted on the ex-date at the announced amount, and what reached the bank is the person's record beside them (ADR-026); corporate actions are decided once for everyone, on two sources, never per account (ADR-025) — the per-account apply/undo of Phase 5 below is gone.

### Phase 1 — Kosh design system and app shell · M
*Ships: the app looks and moves like the design, in light and dark, on phone and desktop.*
- Tokens, theme, fonts, component overrides; the kit (§2); `/kit` gallery; `lint:design`.
- AppShell: sidebar ("Your money": Overview, Holdings, Groups · "People and access": Accounts and people, Shared with me, Who can see what, Activity), phone bottom tabs (Overview · Holdings · Groups · Accounts), user card, theme switch.
- Every destination routed with its real page header and an empty state; sign-in restyled.
- **Done when:** `/kit` matches the identity board in both themes; shell passes keyboard and 44px-target checks; e2e covers navigation and theme switch; no hex outside `tokens.ts`.

### Phase 2 — People, accounts and sharing · L  *(roadmap M8's sharing screens, pulled forward)*
*Ships: a family sets up its people and accounts, invites each other and a fund manager, and can always see who can see what.*
- Backend: holder kind (person with a login / no login / HUF) and optional "this is me" link; group kind; invite expiry (14 days), send again, cancel; people names and counts for owners only ("Shared by X" for everyone else); who-can-see-what; shared-with-me; leave an account; new-arrival and lost-access notices; activity feed for access changes (owners, plus your own); invite email and in-app notice through Novu (never an amount in it).
- Screens: Accounts and people · Add a person · Add an account · Share (account and holder, with "Check before you send") · Who can see what (grid on desktop, lists on phone) · Shared with me · Groups (create, edit, kinds) · Activity · the arrival page ("3 accounts were just shared with you" → save as a group) · states (welcome, pending invite, last owner, access removed while open, mistyped address).
- Adopted from the design's suggestions: editors undo only their own uploads; owner invites need a second confirm; the person who loses access is told once. The per-account "Not this one" exception was dropped (owner). One-step "Hand over" was adopted: an owner offers an account they own on its own, or all of a holder's accounts, to someone on Kosh; when that person accepts they become an owner and the giver steps off or keeps View (ADR-034).
- **Done when:** a two-login e2e runs invite → appears for the other login at the right level → level change → remove; every rule on the Rules board has a backend test.

### Phase 3 — Statements in, ledger out · L  *(roadmap M1)*
*Ships: drop a broker file on an account, check what it will do, apply it, undo it, answer what Kosh could not work out.*
- Backend: adapter registry with auto-detect (the user never picks a file type); CSV and XLSX; verbatim file storage; fix ledger re-upload detection; Zerodha holdings and dividend-statement adapters; charges worked out from the ledger; **questions** (unclassified ledger line, share with no ISIN, likely transfer between two accounts, opening balance with no history) with answer and undo-answer; gap detection and the "history complete from …" checklist; uploads, undos and answers in Activity.
- Screens: account page with its tabs (Cash flows · Statements and questions live now; Returns · Holdings · How it's worked out arrive in Phase 4), upload → preview with per-row status → apply → Undo, uploads list, question cards, viewer and editor variants, phone layout.
- **Done when:** a multi-year synthetic Zerodha history imports to "history complete"; re-uploading any file adds nothing; undo then re-import gives identical ledger rows; every raw row traces to its file.

### Phase 4 — Prices, valuations and true returns · XL  *(roadmap M2 + M3 — the first "wow")*
*Ships: Overview, Holdings and Groups show real money: value today, your return, the same money in NIFTY 50 and in gold, and what moved it.*
- Backend: instrument master from bhavcopy and AMFI; `provider_payloads`, `price_bars`, daily jobs and backfill; benchmarks as index-fund and gold-fund NAV series; `account_daily` rebuild (§3); metrics for any selection and window — XIRR, TWR, same-money shadow value and return per benchmark, "how the money moved" (put in, taken out, price gains, dividends, fees, value today), risk figures, and the trail behind each number; per-share attribution (return, versus the person's baseline on the same money, ₹ effect, share of the gain); groups compared, year by year, and "what if this money had followed another group".
- Screens: Overview (scope picker, period, hero, waterfall, ahead/behind lists, groups compared) · Holdings (asset-class bar, filters, table, one-share page) · Groups compared · account Returns, Holdings and "How it's worked out" tabs · the comparison chart.
- A demo family (`yarn seed:demo`): synthetic statements over real historical prices, for development, e2e and screenshots.
- **Done when:** XIRR matches the spreadsheet fixtures to 1e-6; the Dad → Son transfer case reads correctly per account and per group; every headline number opens to its working; warm queries stay under a second for 10 accounts × 10 years; days valued on a stale price say so.

### Phase 5 — Corporate actions and reconciliation · L  *(roadmap M4)*
*Ships: splits and bonuses apply themselves with a before/after, anything unsure becomes a question, and the holdings statement is the cross-check.*
- Backend: NSE feed ingestion → purpose parser → confident ones applied per account, unsure ones become questions with a form; ISIN changes followed by symbol continuity in bhavcopy; mergers and demergers by question; applied-actions history with undo (replay heals everything derived); expected holdings versus the uploaded holdings statement → "unexplained holding" questions; an "unreconciled" mark on figures while questions are open.
- Screens: corporate-action questions with effect preview, applied history with Undo, reconciliation card on the account page.
- **Done when:** the WIPRO 2017 bonus + split case passes end to end; apply wrong ratio → undo → apply right ratio leaves derived data identical to applying it right the first time; an unexplained holding raises a question in one cycle.

### Phase 6 — Dividends and fees · M  *(roadmap M5)*
*Ships: dividends count in the return on the day they arrived; a fund manager's cost is visible as gross versus net.*
- Backend: expected dividends from feed × holdings on the record date; confirm one, confirm all as expected, or import Zerodha's dividend statement; dated by receipt, by pay date with an "unconfirmed" mark until then; fee arrangements (percent of assets a year, fixed, share of profit above a hurdle, invoiced) set by owners only; outside fee payments; every metric computed gross and net.
- Screens: dividend questions and list, fee setup on an account or group (owners), the gross/net switch everywhere a return appears, fee impact in Groups compared.
- **Done when:** a dividend-heavy account's return moves by the dividends with the right dates; gross − net equals fees in a hand-checked case.

### Phase 7 — More brokers, mutual funds, CAS · L  *(roadmap M6)*
*Ships: every family account can be brought in, whichever broker it is with.*
- A column-mapping importer for any broker's CSV/XLSX (map once, remembered per account); Groww and Dhan adapters on their published layouts, falling back to mapping when a file does not match; mutual funds end to end (units, NAV history, Zerodha Coin); CAS through `casparser`; manual accounts (hand-entered trades, flows and valuations for assets with no feed); the same trade arriving through two exports recognised once.
- **Done when:** a CAS file yields fund holdings and transactions through the same gate; a holder with accounts at three brokers rolls up correctly. *Groww and Dhan stay marked "unverified" until real sample exports are checked against them.*

### Phase 8 — Foreign shares and crypto · L  *(roadmap M7)*
*Ships: USD and crypto holdings sit in the same picture, in rupees, with the currency effect shown separately.*
- Account and instrument currency; daily FX rates; price sources for foreign shares and crypto; return split into "in its own currency" and "from the rupee"; benchmarks for those sleeves; a day-end cut-off for markets that never close.
- **Done when:** the USD holding scenario (including the remittance cost) reads correctly; "everything" includes these sleeves. *Sources and cut-off are my defaults until grilling #15 decides them.*

### Phase 9 — Hardening · M  *(rest of roadmap M8)*
- Notifications for questions and sharing (in-app, push, email); installable-app polish and the missing icons; metric cache if measurements ask for it; a security review and an accessibility pass over the whole app; feed-health view; docs; removal of template surface Kosh does not use, once decided.

## 5. How phases ship

All work goes to branch `claude/charming-bell-2jt0fa`. While PR #21 is open, each phase lands on it as its own commits and its description gains that phase's section, so it can be merged at any phase boundary; once it is merged, the next phase opens a fresh PR from `main`. Each phase's report says plainly what runs on real data, what is flagged, and what is waiting on a decision.

## 6. Decisions taken as defaults (say the word to change any)

| # | Decision | Default taken |
|---|---|---|
| 1 | Benchmark for "the same money in NIFTY" | NAV of UTI Nifty 50 Index Fund (regular plan for depth of history), i.e. what an investor could really have earned, dividends included |
| 2 | Gold | NAV of Nippon India Gold Savings Fund |
| 3 | Where uploaded statements are kept | Postgres, next to the batch |
| 4 | Design's suggested rules | adopt: editors undo only their own uploads, second confirm for owner invites, tell the person who lost access · dropped (owner): "Not this one" · adopted (owner): "Hand over" (ADR-034) |
| 5 | Fee shapes (grilling #5) | percent of assets a year, fixed, profit share above a hurdle per financial year, invoiced |
| 6 | Risk-free rate for Sharpe | each person sets their own in Profile (`users.safe_rate`, 0–20%); 6.5% until they do |

## 7. Needed from the owner (none of it blocks Phases 1–5)

- Real sample exports: Zerodha holdings, Groww, Dhan, one CAS — to certify those adapters (Phase 7).
- The open grillings: fee shapes (#5), foreign and crypto sources (#15).
- Whether to delete the unused template surface (API keys / subscriptions, S3 files and CDN endpoints).
- Whether the production server can reach NSE (some cloud ranges are blocked); if not, the daily price job needs a small relay in India.
