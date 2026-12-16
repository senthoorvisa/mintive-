# Catalog and execution endpoints

All endpoints use fictional data only. The optional X-Demo-Org header selects a local tenant and defaults to Atlas. This selector provides no authentication. Use loopback only.

| Method and path | Sample input or behavior |
| --- | --- |
| GET /api/catalog | Models, harnesses, skills, policies, bundles, local agents and activity |
| POST /api/catalog/organizations | Send id and region (US or EU) to initialize a new organization |
| POST /api/llm-gateway/providers/connect | Send provider, optional base_url and credential set to fixture, none or seat. Seat is Anthropic only. |
| POST /api/llm-gateway/providers/{id}/sync-models | Refresh simulated models for a connected provider |
| POST /api/llm-gateway/playground/chat | Send model, prompt and optional stream boolean for SSE |
| POST /api/mcp-gateway/connectors/discover | Send source matching a catalog id, URL, command or docker://demo/{id}. Discovery only previews fixtures. |
| POST /api/mcp-gateway/connectors/from-openapi | Send name, base_url and spec (object or YAML/JSON string). The sample URL https://notes.example.test/openapi.json can replace spec via url. |
| POST /api/mcp-gateway/vmcps/{id}/test-tool | Send name and arguments, for example demo__add with numeric a and b |
| GET /api/mcp-gateway/vmcps/{id}/client-configs | Local examples for six clients. Hosted clients cannot reach this loopback server. |
| POST /api/mcp-gateway/vmcps/{id}/mcp | Local JSON-RPC inspector for initialization, tool listing, calls and resource listing |
| GET /api/plugins/marketplace | Filter using q and kind (mcp, skill, skills.sh or guardrail) |
| POST /api/plugins/install | Send id and optional vmcp and tools list |
| POST /api/agents/quick-create | Send name, harness, model and optional vmcp, skills and effort |
| POST /api/agents/{id}/test-run | Send prompt and optional stream boolean for signed monitor steps |

## Workspace controls

The workspace uses POST /api/workspace/{action} with JSON, scoped by the same demo organization header as the catalog. These actions extend the existing gateway endpoints.

| Actions | Behavior |
| --- | --- |
| policy | Save a set of enabled models, a default, monthly USD limits, member overrides and grants. |
| bundle, toggle | Configure the default vMCP's bucket, single-use approval lifetime and tool availability. |
| request, decide | Bind a pending approval to a tool and its arguments and approve or deny it once. |
| custom | Preview an inert URL, image or package fixture and attach selected tools. |
| link, submit | Create and redeem a one-time hosted environment fixture. Only variable names are accepted. |
| skill, github, sandbox | Import sample Markdown, sync synthetic repository versions and test an activated middleware. |
| setup, hook | Generate rollout previews and submit a local coding-agent hook. |
| record | Retrieve the signed event and public verification key for an event ID. |
| screen, triage, rule | Screen a synthetic sample, resolve a finding or add a session rule. |

Provider connect accepts preview and enabled fields. Playground chat accepts a policy and caller. Agent quick-create supports kind, allowed_tools, pins and triggers. For an approval-gated agent, request a prompt-bound ticket with POST /api/agents/{id}/approval and use its approved ID in test-run. Local runtime configuration, custom connectors, approvals, evidence and activity reset on process restart. Catalog installations, workflow files, policies, agent definitions, bundle settings and tool preferences use SQLite.
