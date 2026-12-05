# Monorepo Agent Guidelines (AGENTS.md)

## 1. Blueprint
**Intent**: Kosh — a family portfolio tracker. Full-stack TS monorepo with E2E type safety. **Online-only**: every figure is computed on the server; the client keeps no local database.
**Core Stack**: 
- **Repo**: Turborepo + Yarn
- **Backend**: oRPC + Orchid ORM + PostgreSQL + pg-tbus + Better Auth
- **Frontend**: React 19 + Vite + TanStack Query over oRPC (installable PWA shell + push; no offline data layer)
- **Packages**: Shared Zod schemas, UI components (MUI)
- **Tooling**: Biome (Tabs, 100 chars, double quotes)

**Architecture Patterns**:
- **Bimodal Docs**: `README.md` (Human) vs `AGENTS.md` (Agent)
- **Access**: the broker account is the unit. `access_grants` gives a user `view` / `edit` / `owner` on one account, or on a holder (all that holder's accounts, including future ones). `rpcPortfolioProcedure` loads the caller's access into AsyncLocalStorage; every account-scoped table filters on it, and writes call `requireAccountLevel`. No teams, no tenant column, no `x-team-id` header.
- **Online-only**: no Dexie/IndexedDB, no web workers, no sync protocol. Reads and writes are oRPC calls.
- **Strict TS**: NO `any`, NO `as unknown`, NO `ts-ignore`.
- **Novu workflows: pull before you change them.** Workflows in `apps/backend/src/novu/` can also be edited by hand in the Novu dashboard, and a deploy syncs the code over Novu only when the workflow code changed (`novu/sync_state.ts`). So before changing anything in `src/novu/`, run `yarn workspace @connected-repo/backend novu:pull` (needs `NOVU_API_URL`, today `https://novu-api.c4elabs.com`, and the key either as `NOVU_SECRET_KEY` or as the environment's network secret `Authorization: ApiKey <secret>` on that host), read `apps/backend/.novu-pull/<workflowId>.json`, and carry any dashboard edits (control values, preferences, names, steps) into the code first, saying so in the commit. If the pull cannot run, stop and tell the person rather than changing the workflow blind.

## Always: Code & Architecture Hygiene
Every change leaves the code at least as modular as it found it. Run the `hygiene` skill (`.claude/skills/hygiene/SKILL.md`) before calling work done.
- **One job per file.** A service does one thing (setup, login, sync…); split a file when it takes on a second job or passes ~400 lines. Routers are thin: validate, call one service.
- **Layers stay apart.** Pure parsing/maths in `packages/*` (no DB, no network); outside calls in a client behind an interface (fakeable in tests); DB access in services; contracts in `zod-schemas`; words in `copy/`.
- **Extend, don't fork.** A second broker/source/kind plugs into the existing interface (e.g. `BrokerConnector`); never copy a module and rename it. Names say what a thing is, not who first produced it.
- **Context files stay true.** When a change alters a folder's structure, contract or a rule an agent must follow, update the nearest `AGENTS.md` in the same commit. Add a folder `AGENTS.md` only when that folder has rules or a recipe that aren't obvious from its code and don't fit its parent's file; keep it short (aim < 30 lines). No restating code, no changelogs.

---

## Layer 2: Active Task
- **Objective**: Build Kosh end to end, phase by phase — `docs/kosh/06-build-plan.md`.
- **Status**: In progress. The plan's table ("Where each stands") is kept current; read it before starting work.
- **Context**: Foundation (online-only, access per account), the design system and shell, and people/accounts/sharing are complete. The server side of statements, prices and returns, corporate actions (decided centrally on two sources, ADR-025), dividends (ADR-026), fees and any-broker uploads is complete; their screens are being built. Dhan accounts can sync from Dhan's API (ADR-020); the parsing is checked against a real account's answers, the login round trip not yet run end to end. Foreign shares and crypto are not started (price sources undecided).

## Layer 3: Decision Records

| ID | Title | Status | Description |
|---|---|---|---|
| [ADR-001] | Pivot to Kosh | Accepted | Repo repurposed as Kosh, the family portfolio tracker (see project.md and docs/kosh/). OneQ journaling removed. |
| [ADR-002] | Snake Case Columns in Raw SQL | Accepted | Always use snake_case in raw SQL Orchid ORM migrations. |
| [ADR-003] | Hybrid Auth (Cookies + Bearer) | Accepted | Support both web and mobile auth via Better Auth bearer plugin. |
| [ADR-004] | Smart CSRF Exception | Accepted | Exclude Bearer-token requests from CSRF checks for mobile compatibility. |
| [ADR-005] | OPFS Storage Persistence | Superseded by ADR-015 | Move binary blobs from IndexedDB to OPFS to prevent browser eviction and improve performance. |
| [ADR-006] | Direct Imports | Accepted | NO barrel exports to ensure optimal tree-shaking. |
| [ADR-007] | Files Metadata Idempotency | Accepted | Use .merge() for files creation to capture asynchronous metadata enrichment. |
| [ADR-008] | Sync Recovery (Lost Files) | Superseded by ADR-015 | Flag `isMainFileLost` allows metadata sync even if binary data is purged from storage. |
| [ADR-009] | Virtual Media Provider | Superseded by ADR-015 | Serve OPFS media via Service Worker fetch interception to avoid avoid `URL.createObjectURL` overhead. |
| [ADR-010] | Token Bucket Rate Limiting | Accepted | Use an optimistic locking Token Bucket in Postgres to prevent table bloat and eliminate background cleanup cron jobs. |
| [ADR-011] | Pull Bundles Renaming | Superseded by ADR-015 | Rename sync table procedures from `pullDelta` to `pullBundles`. |
| [ADR-012] | Backend Security Hardening | Accepted | Implementing strict SSRF guards, dummy hashes for timing attacks, and strict access scoping (now per account, see ADR-016). |
| [ADR-013] | Novu Push Notifications | Accepted | Implemented FCM token synchronization and notification dispatch using Novu with optimistic DB-first tracking. |
| [ADR-014] | Silent Sync Trigger | Superseded by ADR-015 | Implemented FCM silent pushes to wake up the app for background sync, bypassing OS notifications. |
| [ADR-015] | Online-Only Client | Accepted | Kosh has no offline data layer: no Dexie/IndexedDB, workers, OPFS, sync protocol or silent-sync push. Portfolio figures are server-computed over the full ledger, so a local copy could only be stale. The service worker stays for install, update prompt and push. |
| [ADR-016] | Access Per Account | Accepted | No teams and no tenant column. The broker account is the unit of access: `access_grants` gives a user view/edit/owner on an account or on a holder (= all that holder's accounts, present and future). Family members, fund managers and friends are all just people with grants; "family" is a saved group. Only owners share; fees are owner-only. Grants are never updated or deleted (revoke = `revoked_at`), so the table is its own history. `teams_api` (external API keys) is unrelated and unchanged. |
| [ADR-017] | No setOnCreate Beside A Runtime Default | Accepted | orchid-orm 1.73 swaps the values of a `setOnCreate` column and a runtime-default column (our ULID `id`) on insert — the old tenant column was written into `id` this way and every portfolio insert failed. No table combines the two now; keep it that way (see `ulidWithDefault` in `db/base_table.ts`). |
| [ADR-018] | Email + Password Beside Google | Accepted | Password logins work everywhere. In production/staging the address must be confirmed by email before sign-in (`auth-email` Novu workflow; without Novu the link is logged in dev/test only, never in prod). When Google/Apple is linked onto a login whose address was never confirmed, its password and sessions are removed first (`dropUnconfirmedPassword` in `auth.config.ts`) — otherwise a stranger who pre-registered the address keeps a way in. |
| [ADR-019] | Devices, Installs And Updates (from MyPropInfo) | Accepted | One `devices` row per device per account, keyed by the server-set `kosh_device` cookie (replaces `push_devices`; old rows copied as `legacy-<id>`). It holds the install, push address and install tries; an iPhone's Safari is paired with its Home Screen app by screen/time zone/language/OS (`zod-schemas/device/devices.ts`). The install offer comes back 48h after it was last shown or closed on that device, never where installed; iPhone push installs first; "Not now" is per account on a 3/7/14/30-day ladder (`users.asks`). New versions download and go in on their own when nothing is in hand; the server can refuse old builds (`MINIMUM_APP_BUILD`, 426 `UPDATE_REQUIRED`); `/reset` clears the saved app keeping the sign-in. |
| [ADR-020] | Broker APIs Through The Statement Gate | Accepted | A broker read over its API (any broker behind `BrokerConnector`, `modules/connections`; Dhan first; one connection per account, any number of accounts per login) is normalised to the statement parsers' rows and applied with the same analysers and `applyAnalysis` as an upload: same duplicate and balance checks, one batch per part with the API answer kept verbatim, undo like an upload. Credentials are owner-only and sealed (AES-256-GCM, `BROKER_CREDENTIALS_KEY`, else derived from `BETTER_AUTH_SECRET`); Kosh only calls read endpoints. |
| [ADR-021] | Notifications Through One Door (from MyPropInfo) | Accepted | Every message to someone who uses Kosh goes through `notify()` (`modules/notifications/services/notify.notifications.service.ts`): their choices per kind and channel (`users.notification_prefs`, rules in `zod-schemas/notifications/notifications.ts`, quiet by default, `access_changed` and `questions_waiting` always in the bell) and whether a device has a live push address pick the channels, then the `notification.requested` bus event carries it to Novu's one `activity` workflow with retries. Only an invite to an address that is not a login yet uses `access-shared`. A push tap opens its screen in the open window (`sw.ts` `openOrFocus` + `useServiceWorkerNavigation`); Firebase shows the push, the worker never shows it twice. Where a person waits on someone, `GetNotified` offers the next way they lack: push on this device, then email. A new kind of message adds a kind, its copy and its settings row in the same change. |
| [ADR-022] | Live Updates Over Postgres (from MyPropInfo) | Accepted | One oRPC event-iterator stream per signed-in tab (`realtime.subscribe`), open while the tab is in front. A change is announced with `pg_notify` on `kosh_realtime` (`modules/realtime/services/realtime.service.ts`): `onLedgerChanged` announces the account inside its transaction (told on commit only), grants/revokes announce the people named, a market sync that wrote prices announces `prices`. Each server process holds one LISTEN connection; a stream passes on only what its person can see, never a figure, and the app reads its queries again (`use-realtime.ts`). Shutdown ends the streams first. Never `networkidle` in e2e: the stream keeps the network busy. |
| [ADR-023] | Deleting A Login | Accepted | Profile → "Delete my login": the person types their address; every session ends and push stops (`modules/users/services/deletion.users.service.ts`). The auth middleware refuses a login with a deletion pending, since the cookie cache would otherwise keep a session alive for 5 minutes. Signing in again within 30 days cancels it (better-auth `session.create.after`). After that a daily job (`purge_deletions.cron.ts`) erases the login: name, address, sign-ins, devices and groups go, and its grants end as `account_deleted`. The `users` row stays, anonymous, for the ledger's history. Accounts only that person owned go with it, ledger and all, deleted leaf-first because ledger tables refuse deletes while referenced; whoever could see one is told. Accounts another owner shares stay. |
| [ADR-024] | Superadmin MCP | Accepted | Claude sessions read production data through one read-only MCP at exactly `/superadmin`, opened only by `SUPERADMIN_MCP_TOKEN` (no login path; browsers refused). Queries run READ ONLY as `kosh_superadmin_reader`, a role that cannot read any secret column (recurrent `superadmin_reader.sql`, enforced by a test). Nothing it offers writes. |
| [ADR-025] | Central Corporate Actions, Two Sources | Accepted | A split, bonus, consolidation, merger, demerger or extinguishment (shares cancelled for nothing) is decided once for every account that held the share; nobody applies, declines or undoes one on an account. It counts (`state: applies`) only when two independent sources agree on it and one is the market (NSE's announcement, NSE's prices on the ex-date, the share's new ISIN); a broker's share credit and holdings statement are one voice between them. Anything else waits for a superadmin (`SUPER_ADMIN_EMAILS`, `/superadmin/actions`) and is not counted meanwhile; mergers, demergers and BSE-only shares always do. A reviewed row is never moved by the checks again. Shares are matched by ISIN, old ISINs and a broker's own security id, never by symbol or name. See `apps/backend/src/modules/corporate-actions/AGENTS.md`. |
| [ADR-026] | Dividends Count As Announced | Accepted | A dividend is paid to the bank, so no statement shows it: Kosh counts announcement × shares held going into the ex-date, on the ex-date, and that is final for returns. What reached the bank (amount, date, bank reference), or that it never came, is the person's own record beside it, shown as a difference to follow up; it never changes a figure. A REIT's or InvIT's distribution counts the same way; its capital part (from the announced breakup) lowers what was invested instead of counting as income. |

## Quick Reference
- **Dev**: `yarn dev`
- **Build**: `yarn build`
- **Check**: `yarn lint`, `yarn format`, `yarn check-types`, `yarn knip`
- **Gates**: `.githooks` (set by `yarn install`): pre-commit runs Biome on staged files; pre-push runs knip and check-types. CI blocks on lint, knip, high or critical advisories in production dependencies (`yarn audit --groups dependencies`), the design guard, tests, e2e and both Docker images. Something used only from an ignored place (a migration, a console not built yet) is exported with a `/** @public */` note, not left for knip to flag.
- **DB**: `yarn db g <name>`, `yarn db up`, `yarn db seed`
- **Production data**: the read-only `kosh-superadmin` MCP (`.mcp.json`; needs `KOSH_SUPERADMIN_URL`, the key arrives as a network secret). Quote only what the task needs; real data never enters the repo. See `apps/backend/src/modules/superadmin-mcp/AGENTS.md`.

## Module Deep Dives
- [apps/backend/AGENTS.md](apps/backend/AGENTS.md)
- [apps/frontend/AGENTS.md](apps/frontend/AGENTS.md)
- [packages/AGENTS.md](packages/AGENTS.md)
- [packages/ui-mui/AGENTS.md](packages/ui-mui/AGENTS.md)
- [packages/zod-schemas/AGENTS.md](packages/zod-schemas/AGENTS.md)
