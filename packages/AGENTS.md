# Packages Guidelines

## Architecture

### NO Barrel Exports
- NEVER create `index.ts` re-exporting everything
- Direct imports: `import { Button } from '@connected-repo/ui-mui/form/Button'`

### Tree-Shaking
- `"sideEffects": false` in package.json
- Direct file exports via `exports` field

### Internal Imports
- **Within package**: Relative imports (`./Component`, `../folder/Component`)
- **Between packages**: Package exports (`@connected-repo/package/path/Component`)

## Available Packages

### @connected-repo/typescript-config
Shared TypeScript configs: `base.json`, `library.json`, `react-library.json`, `vite.json`

```json
{ "extends": "@connected-repo/typescript-config/library.json" }
```

### @connected-repo/zod-schemas
Entity schemas, validators, compliance (GSTIN, PAN)

📖 See [zod-schemas/AGENTS.md](./zod-schemas/AGENTS.md)

### @connected-repo/ui-mui
Material-UI components + RHF wrappers

📖 See [ui-mui/AGENTS.md](./ui-mui/AGENTS.md)

### @connected-repo/broker-parsers
Pure: a broker's file or API answer → the neutral rows in `rows.ts` (`TradeRow`, `LedgerLine`, `HoldingRow`, `FnoResultRow`), plus each broker's ledger classifier (by broker in `ledger-classifiers.ts`, so stored lines can be read again) and the shared `ledger-validator.ts`. `charges.ts` reads a charge line's kind (brokerage, DP, AMC…) again from the rule that classified it. One folder per source (`zerodha/`, `dhan/`, `template/`). Headers are compared through `normaliseCell`/`snakeHeader` (case, spaces and underscores alike), so a CSV and an XLSX of one report detect the same; `detect.ts` tries more specific kinds first (the Tax P&L before dividends, whose columns it contains). `stated-period.ts` reads the dates a file says it covers ("… from 2024-04-01 to 2025-03-31") from its title rows, so a quiet year still counts as covered. The Tax P&L is read twice: its F&O sheet (`tax-pnl.ts`) and its equity sales (`tax-pnl-exits.ts`, `EquityExitRow`). `same-trades.ts` / `same-lines.ts` say which of a file's trades and ledger lines are already in through another export (other ids or words): every analyser uses them, so nothing counts twice. Fixtures are synthetic; real statements never enter the repo.

### @connected-repo/finance-math
Pure money maths: XIRR, time-weighted and Dietz returns, risk figures, cash-flow helpers, and `trade-charges.ts` — the taxes and fees on an Indian equity trade from the rates in force on its day (dated tables: STT, stamp duty, exchange, SEBI, GST), and a settlement's one bill split by kind and across its trades. The bill is the truth: the worked-out parts give way to it, and what is left over is brokerage. A new rate is a new dated row, never an edit of an old one. `settlement.ts` pairs each ledger bill with the trades it paid for: brokers date a day's bill on the trade day (Dhan) or on settlement (Zerodha), and the reading that leaves only small charges is kept. `path.ts` draws a return series for the notes: month by month, ₹100 grown, how far below its best, and when a fall was made back.

### @connected-repo/corporate-actions
Pure maths: the announcement parser (`announcement.ts`, `purpose-parser.ts`; tested on NSE's own wording from 2023–26), `distribution.ts` (a REIT's or InvIT's payment → interest, dividend, capital, other; trusted only when the parts add up), `holdings.ts` (central actions → `HoldingEvent`s, holdings at a date, cost carried through mergers and demergers; a whole holding stays whole — fractions are paid in cash), `swap.ts` (the ratio a share swap's counts imply: 31 → 356 is 23:2), `kept.ts` (what shares sold on a day would have become: the actions after it, and the dividends on what was held going into each ex-date), `lots.ts` (which buys each sale took, oldest first, through splits, bonuses, mergers and demergers, with the dividends those shares were paid while held), `switches.ts` (which later buys of the same person each sale's money paid for, the oldest sale's money first), `verify.ts` (does a second source — prices, a share credit, a holdings statement — agree with a factor?), adjustment and reconciliation.

## Adding Package

1. Create: `packages/my-package/`
2. Add package.json: `"sideEffects": false`, configure `exports`
3. Create tsconfig.json extending base
4. Add to root workspaces

```json
{
  "name": "@connected-repo/my-package",
  "type": "module",
  "sideEffects": false,
  "exports": {
    "./*": {
      "types": "./src/*.ts",
      "import": "./dist/*.js"
    }
  }
}
```

## Troubleshooting
- **"Cannot find module"**: Run `yarn build`, verify exports, restart TS server
- **Tree-shaking not working**: Check `"sideEffects": false`, use direct imports
