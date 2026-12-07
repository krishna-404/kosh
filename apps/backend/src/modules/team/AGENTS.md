# team

What Kosh's team (the superadmins in `SUPER_ADMIN_EMAILS`) is told, ADR-027. Messages go through
`notify()` like any other (ADR-021): `team_alert` and `team_digest`, offered in settings only to
someone who can review.

- **Watch every outside source and job.** A step that reads a source runs inside
  `watchSource(source, problems, step)`: the problems it adds, or the error it throws, are its
  failure; nothing is a success. A scheduled job under `underLock` is watched by it; one outside
  it uses `watchJob(label, work)`. A new source gets a name in `SOURCE_NAMES`. A login that ran out
  is the person's to renew, never a source failure.
- **Never throw from recording**, and record outside a transaction that may roll back
  (`underLock` records after it).
- **The daily list carries no amounts and no one's name**: shares, kinds, counts. A new kind of
  thing waiting on the team is one more numbered section in `digest.team.service.ts`.
- **The team's feeds page** (`feeds.team.service.ts`, router `team.feeds`, superadmins only) reads
  the same `source_health` rows plus price dates; a new source shows there once it is watched.
