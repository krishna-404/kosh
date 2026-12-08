# Backend Agent Guidelines (AGENTS.md)

## 1. Blueprint
**Intent**: Robust, event-driven oRPC backend with strict schema enforcement and zero-downtime compatibility.
**Core Stack**: oRPC, Orchid ORM, pg-tbus, Better Auth, Novu.

**Key Architectures**:
- **Event-Driven**: `pg-tbus` for async tasks (notifications, usage tracking) and events.
- **Online-only API**: plain request/response oRPC. There is no sync protocol, no pull-bundle endpoints and no silent-push cron.
- **Backward Compatibility**: N-1 frontend support; additive-only migrations; two-step deletions.
- **Access Per Account**: the broker account is the unit of access. `access_grants` holds every permission: a user gets `view` / `edit` / `owner` on one account, or on a holder (`persons`), which covers all that holder's accounts including future ones. `rpcPortfolioProcedure` loads the caller's access once per request into AsyncLocalStorage (`lib/request-context.ts`); every account-scoped table's default scope filters on it, and anything that changes data calls `requireAccountLevel` / `requirePersonLevel` (`modules/portfolio/services/access.portfolio.service.ts`). An account the caller cannot see is `NOT_FOUND`, never `FORBIDDEN`. There are no teams, no tenant column and no `x-team-id` header.
- **External API keys**: `teams_api` (key-authenticated OpenAPI consumers) is a separate, unrelated tenancy.

---

## 2. Active Task
**Context**: Building Kosh phase by phase per `docs/kosh/06-build-plan.md` (its table says where each phase stands).
**Current Status**: Server side of phases 2–7 is in: sharing, statements and questions, market data, returns, corporate actions (central, two sources), dividends, fees, and Kosh's own statement layout for any broker.
**Where things live** (`src/modules/`):
- `portfolio` — people, accounts, groups, access (`access.portfolio.service.ts` is the only place levels are decided), hand-overs (`handover.portfolio.service.ts`, ADR-034: ends and starts grants only through it), the directory, activity.
- `imports` — statements in: `recognise` (file → kind) → an analyser per kind (`tradebook` / `ledger` / `holdings` / `tax_pnl`, source-agnostic) → `apply` (one transaction) · `uploads` (list, undo). A ledger line no rule knew stays a question until a rule for it lands; `classify_again` reads every waiting line with the rules as they are now (`ledgerClassifierFor`), once at server start, and counts what they are sure of through the same `recordClassified` an upload uses. A holdings statement's Sector column sets `instruments.sector` on apply (`sectors.imports.service.ts`, the latest statement wins); `fillSectors` at server start gives a share still without one the sector a kept statement names, and reads the files kept before sectors were read once (`settings` key `instruments.sectors_from_files`). `questions` — what Kosh could not work out, and the answers. A batch keeps the dates its file says it covers (`covers_from`/`covers_to`); what is covered per kind is those plus the lines' spans (`coverage.imports.service.ts`), and "What Kosh still needs" — the plan per financial year and the files to download next, up to today — is pure in `lib/plan.imports.ts`, fed by `plan.imports.service.ts`. A Tax P&L's sales of shares count on days no tradebook covers and give way when one does (`tax_pnl_sales.imports.service.ts`, `replaceTaxPnlSales` after every apply and undo of a tradebook or Tax P&L; ADR-037).
- `connections` — accounts read from a broker's API, any broker behind `BrokerConnector` (see [its AGENTS.md](src/modules/connections/AGENTS.md)); `cron_jobs/broker_sync.cron.ts` syncs each evening and renews logins.
- `team` — what the superadmins are told: a source or job that stopped working, and a daily list of what waits on them (see [its AGENTS.md](src/modules/team/AGENTS.md)); `cron_jobs/team_digest.cron.ts` sends the list.
- `superadmin-mcp` — read-only MCP for Claude sessions at `/superadmin`, opened only by `SUPERADMIN_MCP_TOKEN` (see [its AGENTS.md](src/modules/superadmin-mcp/AGENTS.md)).
- `market-data` — downloads (stored verbatim in `provider_payloads`; a plain-text file gzipped), closes, the sync. Exchanges are `ExchangeFiles` entries (`lib/bhavcopy.market.ts`: where a day's file is, what an answer means, how Kosh introduces itself) read by one generic step (`exchange_prices`). NSE is read first; a share its files never carried moves to BSE (ADR-029). A second exchange is an entry, not a copy of the step.
- `metrics` — the per-account day-by-day series (in memory, keyed by `ledgerVersion:pricesVersion:today`) and everything computed from it: returns, holdings, groups compared, what-if, one share's history (its trades, actions, dividends and broker credits, and the trades of a share merged into it), what selling did (`sold.metrics.service.ts`, ADR-031: each sale's profit or loss — the buys it took, oldest first, `saleLots`, with their dividends — and, while held, against the same money in the baseline, in on the buy days and out on the sale day; and, had it been kept to today (`keptSince`), against the portfolio's time-weighted return over the sale's own days (`movedWith` over `coreReturns`' daily returns, so a day the portfolio fell to nothing before the sale does not touch it) and the baseline; the yardsticks are in `sold_figures.metrics.ts`, the answer and the profit and loss totals are shaped in `sold_shape.metrics.ts`), and what trading cost, and how things moved (`moves.metrics.service.ts`, ADR-035: every rolling period the header offers, 1d to all, and the days picked; the selection's time-weighted return and each held script's own price move through splits and bonuses, each against the baseline; the period starts and the move are pure, in `moves.metrics.ts`; what is held now and each script's move over some days is `held_moves.metrics.service.ts`, shared with sectors; a script whose prices start inside the days is measured, with the baseline, from its first close and says so in `since`), profit and loss (`pnl.metrics.service.ts`, ADR-039: each script's window gain from `buildHoldings` split into sales — oldest shares first, a share held at the window's start costing its value then (`heldBy`) — dividends and the rest, in `pnl.metrics.ts`; the total is `getReturns`' made and what no part names is `parts.other`), and by sector (`sectors.metrics.service.ts`, ADR-038: each sector's move is its scripts' own price moves weighted by their value at the period's start at today's counts, in `sectors.metrics.ts`, also set against its index's fund over the same days; scripts with no sector are `unknown`; `money.moves` adds the same per period). A share's sector is `sectorOf` (`sectors/lib/sector_of.sectors.ts`: the chosen one, else the broker's) — read it nowhere else. F&O is kept apart (ADR-032): a ledger line classed `fno` is an `ExternalFlow` with `what: "fno"` and in `AccountSeries.fno`, so XIRR and the baseline see it as money leaving or joining the shares; whose the cash is between the two is `sharesPart` (`cash_pots.metrics.ts`, ADR-040: F&O's for 30 days after an F&O line unless the owner chose `broker_accounts.cash_for`), and `returns` adds only the net of the cash moved to put in or taken out, never a gain — unless the header's kinds hold all three (`fnoInReturn`): then `sleeveOf` drops those flows from the whole account (`Selection.fnoCounted`), every figure counts F&O's result, and `returns` names it `moved.fnoGain` instead; `fno.metrics.service.ts` gives F&O's own figures (ledger net by financial year, the Tax P&L's breakdown from `raw_fno_results`). Benchmarks come from `loadBenchmarks()`: the person's baselines from their view (`users/services/view.users.service.ts`, ADR-036), the main one first; a share or fund is priced like any held one (the market sync tracks what anyone chose), and one of their own selections is its time-weighted index (`selectionIndex`). `windowFor` (`window.metrics.ts`, with the pure sums over a window) rolls each period back from today (`rollingFrom`) or takes the days picked; `describeWindow` tells the client since when, whether it is the whole history and whether it is long enough for a yearly rate. Holdings, Sold and a script's page follow it (ADR-036): a script's worth on a day is `script_worth.metrics.ts` (`heldOn`, `worthOn`), its figures over the window are pure in `script_window.metrics.ts` (`windowFigures`: worth at the start as money in, flows inside, worth at the end as money out, the baseline through `shadowOf`), and one script's page is `script.metrics.service.ts` (whole history, chart from the window's start with the main baseline's closes on the same days). Under "All" they equal today's figures exactly (`windowed.test.ts`). `loadSelection` (`selection.metrics.service.ts`, with `resolveScope`) cuts each account to the header's kinds (`sleeves.metrics.ts`): equity and commodity together are the whole account (with F&O too, F&O's lines are no flow); one alone is only those holdings, bought as money in, sold and dividends as money out, no cash, and no F&O. the ride figures (volatility, Sharpe, Sortino, biggest fall) and what stands behind them, on market days, from `risk.metrics.service.ts`. A charge says its kind: a ledger charge is read again by the classifier rule its event names (`chargeOfLine`); a settlement's bill beyond its trades is split by the statutory rates on the day (`splitTradingCost`), the rest being brokerage, and spread over the trades it settled.
- `assets` — things no broker reports (ADR-033): `asset_entries` for an account with an `asset_kind`; `metrics/services/assets.metrics.ts` builds its series instead of the ledger one, `asset_holdings.metrics.ts` its Holdings line.
- The value chart in `returns` (`metrics/services/chart.metrics.ts`, pure): a point a day up to `CHART_POINTS` days, evenly sampled to that many beyond (the risk drawings line up with the same dates); `chart.flows` are the window's deposits and withdrawals only, net per day with their count, taken from the selection's own flows (so a transfer paired inside it, F&O and dividends never show).
- `sectors` — what each sector is compared with and a share's sector set by hand (see [its AGENTS.md](src/modules/sectors/AGENTS.md)); the market sync calls `keepSectorIndices` after deciding what to track.
- `corporate-actions` — what splits, bonuses, mergers and demergers did, decided centrally on two sources (see [its AGENTS.md](src/modules/corporate-actions/AGENTS.md)); `instruments` — one share, one instrument (`resolve`, `merge` folds duplicates).
- `corporate-actions`, `dividends`, `fees` — each registers itself with the series in `metrics/services/series_sources.metrics.ts` (`setHoldingEventSource`, `setDividendSource`, `setPayoutSource`, `setFeeSource`) rather than being imported by it. Dividends follow `onHoldingsChanged`; their amount is the announcement's, the bank record is the person's (ADR-026).
- Anything that changes an account's ledger calls `onLedgerChanged(accountId)`; anything that changes what the figures mean calls `bumpLedger(accountId)`.
**Tests**: each module has a `*.test.ts` that drives the real routers as different people against Postgres. Contracts are zod schemas in `packages/zod-schemas/src/kosh/*` and every endpoint declares its `.output()`.

---

## 3. Decision Records
| ID | Title | Status | Description |
|---|---|---|---|
| [ADR-B01] | Additive Migrations | Accepted | Never rename/drop in one deployment to avoid downtime. |
| [ADR-B02] | Mutex Cron | Accepted | Prevent concurrent cron runs via a Postgres advisory lock (`pg_try_advisory_xact_lock`), safe across replicas. |
| [ADR-B03] | Soft Delete | Superseded | Was mandatory for sync tombstones. Kosh ledger tables never delete: retraction is a superseding event (docs/kosh/01-architecture.md §3). |
| [ADR-B04] | Files Merge On Create | Accepted | Use .merge() on create to capture asynchronous metadata. |
| [ADR-B05] | Backend Hardening | Accepted | Strict SSRF guards on webhooks, dummy hashes for API keys, and server-side access scoping (per account). |
| [ADR-B06] | No setOnCreate Beside A Runtime Default | Accepted | Never put a `setOnCreate` column on a table whose `id` uses `ulidWithDefault()` — orchid-orm 1.73 swaps the two values on insert. |
| [ADR-B07] | Traces Over OTLP (Sentry 11) | Accepted | OpenTelemetry owns tracing (`otel.sdk.ts`): our sampler (`utils/trace_sampler.utils.ts`), spans to Sentry over OTLP (`getOtlpTracesEndpoint`) and to `OTEL_TRACE_EXPORTER_URL`. Sentry handles errors only: never set `tracesSampleRate`; `beforeSendSpan` never sees our spans. Privacy is `utils/scrub_span_exporter.utils.ts` (bound SQL values, client addresses, query strings, ids in names) plus `dataCollection` all off; never turn on pg `enhancedDatabaseReporting`. Sentry's OTLP intake takes the environment from the `deployment.environment` resource but the release only from a `sentry.release` span attribute, stamped on each span at start. |

## Technical Guidelines

### Module Structure
```
src/
├── modules/<module>/
│   ├── tables/
│   ├── routers/
│   └── events/
├── procedures/ (public, protected, sensitive, open_api)
├── db/ (db.ts, base_table.ts)
└── events/ (tbus setup)
```

### Database & Migrations
- **Auto-Gen**: `yarn db g <name>` is MANDATORY.
- **Descriptive IDs**: `userId`, `accountId` (PascalCase class, snake_case columns).
- **Account-scoped tables**: carry `accountId` and the `scopes.default` filter on `ctx.accountIds` (copy `cash_flows.table.ts`). A table without an `accountId` is not protected by the safety net.
- **Queries in Orchid ORM** (ADR-028): no raw SQL without a `// raw-sql: <why>` beside it (`yarn lint:sql`). A system job that must see every account (sync, merge, deletion) says so with `.unscope("default")` on scoped tables, since it may run inside someone's request. `insertMany(...).onConflictDoNothing()` returns nothing: to know what was added use `createMany(...).onConflictDoNothing().pluck(<column>)`. Operators take a column as `db.<table>.column("x")`; `where({ a: (q) => q.ref("b") })` compares two columns.

### oRPC Endpoints
```typescript
// Portfolio data: rpcPortfolioProcedure — reads are already limited to the
// caller's accounts; a write states the level it needs.
export const apply = rpcPortfolioProcedure
  .input(schema)
  .handler(({ input }) => {
    requireAccountLevel(input.accountId, "edit"); // 404 if unseen, 403 if view-only
    return doTheWrite(input);
  });

// Session only, no portfolio data: rpcProtectedProcedure.
```

### Event Bus (pg-tbus)
- **Emit**: `tbus.emit(eventDef, payload)`.
- **Tasks**: `tbus.registerTask(taskDef, handler)` with exponential backoff.

### Security
- **Auth**: Better Auth for sessions; `api-key-auth` for external.
- **Devices** (`modules/devices`, ported from mypropinfo, ADR-019): `applyDeviceCookie` (main handler, before auth) issues the `kosh_device` cookie on `/api/auth` and `/api/user-app` (not to bearer calls), renewed monthly. `devices.report` upserts this device's row and takes over a push address from any other row (`replaced`) before syncing Novu's FCM list; `devices.here` applies the pairing and offer rules from `@connected-repo/zod-schemas/device/devices`. `push_devices` is no longer written (rows copied by migration 0019). `configs/compat.config.ts` holds `MINIMUM_APP_BUILD`: a build older than it (`x-app-build`) gets 426 `UPDATE_REQUIRED` and `Clear-Site-Data`.
- **Notifications** (ADR-021): call `notify(userIds, kind, { title, body, path })`, never `triggerNotification` directly, for anyone who has a login; never an amount in a message. Fire-and-forget helpers live in `modules/portfolio/services/notify.portfolio.service.ts` (`notifyShared`, `notifyAccessChanged`, `notifyHandover`, `notifyQuestions`, `notifyStatementAdded`, `notifyUploadUndone`). `notifications.preferences` / `setPreferences` read and write `users.notification_prefs`. Tests read messages off the mocked `tbus.publish` (`modules/notifications/notify.test.ts`).
- **Novu sync** (`novu/sync_state.ts`, ported from mypropinfo): the backend syncs its workflows to Novu 8 s after start (retrying at 30 s and 2 min) only when the fingerprint of `novu/workflows/` and `novu/lib/` differs from the one recorded after the last successful sync (`settings` key `novu.sync`), or when Novu lacks a workflow; otherwise dashboard edits are left alone. `novu:pull` writes Novu's current workflows to `.novu-pull/` (ignored); run it before changing a workflow (root AGENTS rule). The sync itself is one `fetch` to `POST /v1/bridge/sync` (`novu/bridge_sync.ts`), never `npx novu`: in mypropinfo the CLI download into every new container filled the server's disk. `scripts/deploy_novu_sync.sh` and `novu:sync` are manual and always sync.
- **Procedures**: Use `rpcSensitiveProcedure` for data-destructive actions. `rpcSuperAdminProcedure` (`SUPER_ADMIN_EMAILS` / `SUPER_ADMIN_PHONE_NUMBERS`, verified address) guards Kosh's own reviewers' desk; it is not the superadmin MCP, which only `SUPERADMIN_MCP_TOKEN` opens.

### Testing
- **Vitest**: Test all CRUD operations against the real test database. `defaultContext` (from `test/setup.ts`) is a signed-in user; `createUserAndLogin()` makes another. Drive routers with `createRouterClient(router, { context })`, or call services inside `requestContext.run(await loadAccess(user), ...)`. Any new endpoint that touches an account needs a test for each level (see `access.test.ts`).
- **Shared rows stay untouched in tests**: test files run side by side, each in its own transaction, so a row they all reach (`market_state` id 1) written in one stays locked until that test ends and stalls the others. After adding price bars, call `clearSeriesCache()`; never bump `pricesVersion`. A share a test's statement adds is such a row too: each test file makes up ISINs with an issuer tag of its own (`INETA1A01011` in one file, `INETB…` in the next; take an unused tag), or two files adding the same share wait on each other. Logins are such rows too: a file that needs a superadmin signs up its own address (`signUpSuperadmin`, the addresses `.env.test` lists) — two files sharing one deadlocked against a stored feed page.

## Quick Reference
- **DB**: `yarn db g <name>`, `yarn db up`, `yarn db seed`
- **OpenAPI**: `yarn gen:openapi`
