# Superadmin pages

The review desk (`/superadmin/actions`), where Kosh's team decides splits, bonuses,
consolidations, mergers and demergers once for every account that held the share (contract:
`zod-schemas/kosh/corporate_actions.zod.ts`, router `corporateActions`); and the data feeds
(`/superadmin/feeds`, router `team.feeds`: every source and job, price dates, unpriced shares); and
the sectors desk (`/superadmin/sectors`, router `sectors`, contract `sector_admin.zod.ts`: what each
sector is compared with, and a share's sector set by hand; `sectors.queries.ts` refreshes every
figure after a change).

- **Routes**: `ROUTES.reviewActions`, `ROUTES.feeds`, `ROUTES.sectorDesk`, all under `/superadmin/`. Never route
  `/superadmin` itself: nginx sends that exact path to the backend's MCP.
- **Who sees them**: each nav item is `reviewersOnly` (shown when
  `corporateActions.canReview` is true); the page shows "Only Kosh's
  reviewers can see this" otherwise, and on any 403. The server is the gate.
- **Every `review.*` and `sectors.*` call is rate-limited (~30/min)**: searches go through
  `useDebounced` (400 ms) and `searchable` (2 characters or more); keep it so.
- **After a decision** refresh with `useRefreshMoney` (it covers
  `corporateActions` too): the desk, every account's list, the questions and
  every figure follow a decision at once.
- A share Kosh does not know yet comes back from `searchShares` with
  `id: null`; `addShare({ isin })` makes it known before its id is used.
- Account screens never decide: the Statements tab only shows
  `corporateActions.forAccount` and tells the person when a share is being
  checked (`holding_mismatch.beingChecked`).
