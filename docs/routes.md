# Route reference

The public shell offers product discovery. The workspace shell exposes a separate local navigation hierarchy. Launch Demo is a direct link to /app.

## Public routes

| Path | Page |
| --- | --- |
| / | Home |
| /mcp-gateway | MCP Gateway |
| /llm-gateway | LLM Gateway |
| /agent-monitor | Agent Monitor |
| /agent-identities | Agent Identities |
| /coworker-agents | Coworker Agents |
| /patch-guard | Patch Guard |
| /integrations | Integrations |
| /pricing | Pricing |
| /resources | Resources |
| /docs | Documentation |
| /about | About |
| /contact | Contact |

## Application routes

| Section | Paths |
| --- | --- |
| Overview | /app |
| MCP Gateway | /app/mcp, /app/mcp/registry, /app/mcp/bundles, /app/mcp/activity, /app/mcp/policies |
| LLM Gateway | /app/llm, /app/llm/policies, /app/llm/providers, /app/llm/usage |
| Agent Monitor | /app/monitor, /app/monitor/activity, /app/monitor/sessions, /app/monitor/rules |
| Agent Identities | /app/identities |
| Coworker Agents | /app/agents, /app/agents/skills, /app/agents/runs |
| Patch Guard | /app/patch-guard, /app/patch-guard/review, /app/patch-guard/rules |
| Integrations | /app/integrations |
| Settings | /app/settings |

Patch Guard’s Overview tab uses its section root. Public modules map to the corresponding workspace section. Only entries in the catalog resolve.

The MCP pages link to the page-scoped enterprise session at `/app/settings#hosted` and `/app/settings#store`. One-time sample environment forms open at `/app/settings#submission=<ticket>` in the same browser. OAuth and MCP protocol paths shown in the inspector belong to an in-memory adapter.

The enterprise session has direct links for workloads (`/app/settings#workloads`), skills (`#skills`), screening (`#guard`) and gateway policies (`#policies`). Agent Identities, Coworker Skills, Patch Guard and Agent Monitor Rules link to their corresponding controls.

Settings also accepts `#inference`, `#hooks`, `#activity` and `#coworkers`. LLM, monitor, and coworker pages link to the corresponding local workspaces.

### Local automation demo

Open /app/settings#automation for Slack, simulated pull requests, transcripts and Teams approval cards. Use /app/settings#admin for scoped demo keys, GitOps and guard confirmation. The connector setup link is /app/settings#connectors.

POST /v1/admin/demo creates an independent disposable HTTP demo session for 15 minutes. Use its session as X-Demo-Session and key.value as the Bearer value for local REST requests. Never send real credentials. These fixtures do not share the browser settings session. The server holds at most 32 sessions per process.

- GET /v1/admin/usage aggregates retained synthetic events.
- GET and POST /v1/admin/keys list and issue scoped keys. POST /v1/admin/keys/{id}/rotate replaces a key. DELETE /v1/admin/keys/{id} revokes it.
- GET and POST /v1/admin/{kind} list or create records with id and spec. GET, PUT, PATCH and DELETE /v1/admin/{kind}/{id} operate on one record. PUT and PATCH accept the spec directly. See src/types/admin-demo.ts for all 15 kinds and permissions.
- POST /v1/admin/gitops/plan and /v1/admin/gitops/apply accept YAML or JSON with resources containing kind, id and spec. Reference fixtures as vault://name or provider://provider/path. Only explicit prune: true removes missing records.
- POST /v1/admin/mcp supports JSON-RPC tools/list and tools/call. Use the session's mcp.oauth fixture instead of the REST key. Workload calls require an explicit Admin MCP owner grant and X-Demo-Bundle in addition to the scoped identity fixture. The built-in server remains available during a gateway pause.

See the [catalog API reference](catalog-api.md) for local discovery, installation, testing and agent launch endpoints.
