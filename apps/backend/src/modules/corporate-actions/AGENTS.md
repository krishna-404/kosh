# corporate-actions

What a split, bonus, consolidation, merger or demerger did to a share, decided **once, centrally**,
for every account that held it (ADR-025). Nobody holding the share applies, declines or undoes
anything; only a superadmin (`SUPER_ADMIN_EMAILS`) decides, at `/superadmin/actions`.

**The two-source rule.** A row's `state` is `applies` (counted), `review` (waiting, not counted),
`rejected` or `info` (kept for the record). `verify` makes a row `applies` only when
`SOURCES_NEEDED` (2) independent `confirmations` agree on the factor **and one is the market**
(`nse_feed`, `nse_prices`, `nse_isin_change`). `broker_credit` and `holdings` are one broker's
own books: together they are still one voice. A row with `reviewedAt` set is never moved by
`verify` again. Mergers, demergers, capital reductions and arrangements always wait for a reviewer
(the other company and the cost split are not in the feed). Dividends: see `modules/dividends`.

**Flow** (each step one file in `services/`, run in this order by the market sync):
`feed` (NSE's monthly file, stored verbatim) → `verify` (prices, ISIN changes, credits, holdings
statements) → `credits` (a broker's share credit no announcement explains becomes a
`share_credit` row with `source: evidence`, for review) → dividends settle.

**Holdings** are derived, never stored: `holdings.corporate_actions.service.ts` turns `applies`
rows into `HoldingEvent`s (`packages/corporate-actions/holdings.ts`) and registers them with the
series (`setHoldingEventSource`). `heldGoingInto(book, date)` applies events strictly before the
date. Anything that changes a row's state calls `holdingsChanged(instrumentIds)`, which bumps every
account that held the share or its merger partners and tells `onHoldingsChanged` listeners.

- Adding a confirming source: a pure check in `packages/corporate-actions/verify.ts`, a
  `CONFIRMATION_SOURCES` entry in `zod-schemas/kosh/corporate_actions.zod.ts`, a `from…` reader in
  `verify`. Say whether it is a market source.
- `account.*` is the read-only view for one account; `review.*` is the superadmin desk.
- `corporate_action_applications` is no longer read or written (kept one release for rollback).
