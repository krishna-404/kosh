# corporate-actions

What a split, bonus, consolidation, merger, demerger or extinguishment did to a share, decided **once, centrally**,
for every account that held it (ADR-025). Nobody holding the share applies, declines or undoes
anything; only a superadmin (`SUPER_ADMIN_EMAILS`) decides, at `/superadmin/actions`.

**The two-source rule.** A row's `state` is `applies` (counted), `review` (waiting, not counted),
`rejected` or `info` (kept for the record). `verify` makes a row `applies` only when
`SOURCES_NEEDED` (2) independent `confirmations` agree on the factor **and one is the market**
(`nse_feed`, `nse_prices`, `nse_isin_change`; for a share NSE does not list (`priceSource: bse`), `bse_prices` and `bse_isin_change`; for a swap, `nse_announcement` and `market_ratio`). `broker_credit` and `holdings` are one voice
between them: the announcement plus a broker's records of it done is the double confirmation;
brokers' records alone never count, whatever the ratio. A holdings statement dated
`SETTLED_DAYS` (30) or more after the ex-date that shows the count *without* the action holds it
in `review` whatever else agrees (earlier, a bonus may simply not be credited yet). A row with
`reviewedAt` set is never moved by `verify` again. Mergers and demergers from the feed, capital
reductions and arrangements always wait for a reviewer (the other company and the cost split are
not in the feed). A merger read from a holdings swap is judged by `mergers`: it counts once NSE's
notice of the scheme (the old share's record date or trading suspension for it, or the new
company's allotment under it; `packages/corporate-actions/schemes.ts`) falls when the old share
stopped trading. The ratio comes from the counts alone, and only when they fit one ratio
(`swapTerms(...).exact`; a few shares fit many: 1 → 11 is 11:1 or 23:2); otherwise a reviewer sets
it. Prices never set a ratio and are not needed to count one: the two shares' closes that day only
hold one back when they contradict it (`ratioVerdict`: over 20% below it — the wrong company — or over 5% above, worth more
than its new shares: cash or another security came on top).
Announcements are read only under the share's own ISINs, never by symbol alone. Dividends: see
`modules/dividends`.

**Flow** (each step one file in `services/`, run in this order by the market sync):
`feed` (NSE's monthly file, stored verbatim) → `verify` (prices, ISIN changes, credits, holdings
statements) → `credits` (a broker's share credit no announcement explains becomes a
`share_credit` row with `source: evidence`, for review — except on a share only BSE lists, where `verify` reads it with BSE's closes (`readCredit`): one day that moved by the one whole-share ratio the credit fits makes it a bonus, or a split if the ISIN changed that day, on that ex-date, and it is checked like any other from then on) → `swaps` (a held share whose prices
stopped, gone from the latest holdings statement, with a never-bought share in its place: a
`merger` row with `source: evidence` and the whole-number ratio the counts imply — NSE's feed
carries no mergers) → `filings` (NSE's announcements for both companies, ±45 days around the old
share's last trade, kept as received) → `verify` again → dividends settle. A swap's new company is created from Dhan's
list of shares if Kosh had none, and a counted merger's counterpart is tracked for prices.

**Reading again.** `feed` rows are a reading of the stored files. After a reader change the next
run updates every row no reviewer decided (amount, factor, confidence, `amountParts`) and deletes
the ones it no longer makes (a kind read differently), unless one applies or a dividend rests on
it. A reviewed row is never touched.

**Kinds.** `rights`, `buyback` and `bonus_other` (a bonus paid in preference shares or
debentures) are `info`: they change nothing everyone holds. A buyback or delisting offer is
shown on the holdings question as the likely reason for fewer shares; the holder records their
own accepted shares as a sale paid to the bank (`imports/services/tender.imports.service.ts`). `extinguishment` (shares cancelled
for nothing under an insolvency plan) is entered only by a reviewer, with factor 0. A credit into
an account that held none of the share, with no merger or demerger on anything it held, or one
after a rights issue, is the holder's own (an IPO, a gift, rights shares): it is not sent for
review. The holder sees it against their holdings statement.

**Holdings** are derived, never stored: `holdings.corporate_actions.service.ts` turns `applies`
rows into `HoldingEvent`s (`packages/corporate-actions/holdings.ts`) and registers them with the
series (`setHoldingEventSource`). `heldGoingInto(book, date)` applies events strictly before the
date. Anything that changes a row's state calls `holdingsChanged(instrumentIds)`, which bumps every
account that held the share or its merger partners and tells `onHoldingsChanged` listeners.

- Adding a confirming source: a pure check in `packages/corporate-actions/verify.ts`, a
  `CONFIRMATION_SOURCES` entry in `zod-schemas/kosh/corporate_actions.zod.ts`, a `from…` reader in
  `sources.corporate_actions.service.ts`, weighed in `verify`. Say whether it is a market source.
- `account.*` is the read-only view for one account; `review.*` is the superadmin desk.
- A holdings mismatch where the statement shows fewer names the newest sale the ledger charged a
  DP fee for with no sale in the tradebooks the week before (`untraded_sales.*`), following mergers
  back to the share sold: a missing tradebook, not an action, is the usual cause.
- `corporate_action_applications` is no longer read or written (kept one release for rollback).
