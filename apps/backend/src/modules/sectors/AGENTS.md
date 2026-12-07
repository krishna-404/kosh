# sectors

Which sector a share is in, and what each sector is compared with (ADR-038). System data, nobody's
money: no account scope.

- **A share's sector is `sectorOf(instrument)`** (`lib/sector_of.sectors.ts`): `sector_chosen`
  (a superadmin's) else `sector` (the latest holdings statement's). Select both columns wherever a
  sector is read. Statements and `fillSectors` write `sector` only, never `sector_chosen`.
- **`sector_indices`, one row per sector name**: an instrument Kosh prices (a fund tracking the
  sector's NSE index, or anything a superadmin picked) or null (a superadmin cleared it: no
  comparison). `set_by_user_id` null is Kosh's default. `keepSectorIndices` (end of the market
  sync's `trackInstruments`) only fills a sector with no row, and tracks every row's fund from a week
  before the sector's first buy; it never overwrites a row.
- **Defaults are words, not codes** (`lib/sector_funds.sectors.ts`): each index lists the broker
  sector names it answers to and the words a fund's name must and must not have; `pickFund` prefers
  a direct-plan growth index fund, then an ETF. Codes come from AMFI's list at run time. A sector
  none answers to gets no default. Never average other families' holdings into a yardstick.
- **The desk** (router `sectors`: `desk.sectors.service.ts` for indices, `shares.sectors.service.ts`
  for a share's sector) is `rpcSuperAdminProcedure` only; every write announces `prices` so open screens read their figures again. No write ever goes
  into the superadmin MCP (ADR-024).
- Tests: `sectors.test.ts` fakes AMFI's list through `keepSectorIndices(schemesNamed)` and signs up
  its own superadmin (`superadmin-sectors@kosh.test`).
