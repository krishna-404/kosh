---
name: hygiene
description: Check a change for modularity and separation of concerns, and keep AGENTS.md context files true. Use before calling any code change done, before committing, or when asked to review architecture or update agent context.
---

# Hygiene check

Run on the files this change touched (`git diff --stat` against the branch base).

## 1. Code
For each changed source file, fix (don't just note) anything that fails:
- **One job.** Can its purpose be said in one sentence without "and"? If not, or it passed ~400 lines, split it by job (`<job>.<module>.service.ts`).
- **Right layer.** Parsing/maths pure in `packages/*`; network calls only in a client behind an interface; DB in services; routers only validate and call; contracts in `zod-schemas`; user-facing words in `copy/`.
- **No forks.** Something added "for X" beside an existing "for Y" shares an interface/registry, not a copy. Names describe the thing, not its first producer.
- **Queries in Orchid ORM.** No `$query`, `whereSql`, `` sql`…` `` or driver `.query("…")` where the ORM has a method (where operators, `whereOneOf`, `whereExists`, joins, aggregates in select, `onConflict`, subqueries as values). What must stay raw carries `// raw-sql: <why>`; `yarn lint:sql` checks.
- **No dead ends.** Moved/renamed code leaves no old file, alias or stale import; build outputs (`dist/`) rebuilt if other workspaces import them.

## 2. Words
For every word a person will read that the change added or altered (`copy/*`, emails, push, errors), run the checklist in `docs/kosh/07-voice.md` and fix what fails: plain words, direction in words, each comparison says with what and since when (the header says since when on its pages), no system words, short.

## 3. Context files (AGENTS.md)
- Find the nearest `AGENTS.md` for each changed folder (walk up). Update it if the change altered: where things live, a contract, a rule an agent must follow, or a recipe ("to add a broker…"). Fix anything now false.
- Add a new folder `AGENTS.md` only if that folder has rules/recipes not obvious from its code and not fitting the parent file. Link it from the parent.
- Keep each short: what's non-obvious and what must not be broken. No restating code, no history, no lists of files the tree already shows. Delete lines that stopped being true or useful.
- New ADR-worthy decisions go in the Decision Records table of the right AGENTS.md (one line).

## 4. Verify
`yarn lint` on touched workspaces, `yarn lint:sql`, `tsc --noEmit`, and the tests for touched modules. Report what you changed under each heading in one line each.
