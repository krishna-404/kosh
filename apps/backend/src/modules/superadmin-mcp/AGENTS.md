# superadmin-mcp

Read-only MCP over Kosh's data for Claude sessions the superadmin runs. Served at exactly `/superadmin` (`request_handlers/superadmin_mcp.handler.ts`; nginx forwards that one path).

- **One key.** Only `SUPERADMIN_MCP_TOKEN` opens it (`Authorization: Bearer` or `X-Kosh-Superadmin-Key`). Unset means 404. Requests with an `Origin` header get 403, so browsers are always refused. Never add a login, cookie or email path to it.
- **No free SQL, ever.** Each tool is one fixed lookup with typed (zod) inputs, written with Orchid ORM methods.
- **Missing data → a new tool, when needed.** When a task needs production data no tool gives, add the tool (or a new input on one) in the same change rather than guessing or asking for a query box:
  1. A lookup in `services/<subject>.superadmin_mcp.service.ts`, inside `readOnly`, naming its columns.
  2. Registered in `server.superadmin_mcp.ts` with zod inputs, `READ_ONLY` and a description that says what it answers.
  3. In `superadmin_mcp.test.ts`: added to the tool list, and a case that calls it on seeded data (every answer goes through the sealed-value check).
  4. Shipped like any change; it answers production once deployed.
- **Read-only, always.**
  - Every lookup runs through `readOnly` (`services/read.*`): one READ ONLY transaction, so Postgres refuses any write, including one a called service tries. Tests run inside a test transaction, where this is only a savepoint, so it cannot be tested there.
  - No tool may write. Add a write path only if the superadmin explicitly asks for one.
- **Secrets stay out.** Lookups name their columns: never `select("*")`, never a sealed key, token, password, hash or invite token. `superadmin_mcp.test.ts` seeds sealed values and fails if any answer carries one.
- **Figures as the owner sees them.** A tool that shows what someone sees runs the app's own service inside `requestContext.run(await loadAccess(owner), …)`, never a copy of its maths.
- **Tools stay thin.** `server.superadmin_mcp.ts` validates input and calls one lookup; lookups live in `services/<what>.superadmin_mcp.service.ts` by subject (people, money, shares, market).
