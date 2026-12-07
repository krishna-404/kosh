# connections — accounts read from a broker's API

Any number of accounts per login, at any mix of brokers, each with its own connection (`broker_connections`, one row per account). The account's broker picks the connector; services never name a broker.

- `brokers/broker.connector.ts` — the `BrokerConnector` interface and `BrokerError`. `brokers/<broker>/` implements it: `*.client.ts` (HTTP only, fakeable: `setDhanFetchForTests`) + `*.connector.ts` (wires client to the pure normalisers in `@connected-repo/broker-parsers/<broker>/`).
- `services/`: `store` (row, unsealing, shared constants) · `status` · `setup` (save/disconnect, one-client-one-account guard) · `login` · `sync` (feeds `imports` analysers + `applyAnalysis`) · `scheduled` (cron: evening sync, renewal) · `ended` (a login ran out or was refused → its owners are told once, `broker_login_ended`; a new login clears `login_end_told_at`).
- Secrets: sealed (`lib/secret_box.ts`), owner-only, never returned. Kosh only calls read endpoints.

**Adding a broker:** add it to `CONNECTABLE_BROKERS` and `CLIENT_ID_RULES` (zod `kosh/connections.zod.ts`), write its normalisers in `broker-parsers` (tested on real response shapes, synthetic values), its client + connector here, a line in `brokers/registry.connections.ts`, and its words in the frontend's `copy/connections.copy.ts` `BROKERS`. Nothing else should need to change.
