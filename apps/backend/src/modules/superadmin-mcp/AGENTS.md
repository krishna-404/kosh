# superadmin-mcp

Read-only MCP over Kosh's data for Claude sessions the superadmin runs. Served at exactly `/superadmin` (`request_handlers/superadmin_mcp.handler.ts`; nginx forwards that one path).

- **One key.** Only `SUPERADMIN_MCP_TOKEN` opens it (`Authorization: Bearer` or `X-Kosh-Superadmin-Key`). Unset means 404. Requests with an `Origin` header get 403, so browsers are always refused. Never add a login, cookie or email path to it.
- **Read-only, always.**
  - Every query runs in a READ ONLY transaction with a 15 s limit, on its own two-connection pool, and is rolled back.
  - Queries run as `kosh_superadmin_reader` (`db/migrations/recurrent/superadmin_reader.sql`, re-applied on every `db up`).
  - No tool may write. Add a write path only if the superadmin explicitly asks for one.
- **Secrets stay unreadable.**
  - A new column holding a password, token, key, hash or sealed value goes in `hidden` in that SQL file.
  - `superadmin_mcp.test.ts` fails until it does. A secret-looking name that holds no secret goes in the test's `harmless` list.
- **Tools stay thin.** `server.superadmin_mcp.ts` validates input and calls one lookup. Lookups (`services/lookup.*`) name their columns and run through `readObjects`.
