# Tracefold

A local, unauthenticated AI-agent governance demo built with Next.js, TypeScript and Tailwind. The foundation includes the public site, an independent workspace shell, all 36 planned routes, an original control-plane illustration and deterministic sample records. The gateway and agent workspaces include a local test catalog.

## Run locally

Use Node.js 24 LTS and npm. From the project directory run:

```sh
npm ci
npm run seed
npm run dev
```

Open [the public site](http://127.0.0.1:3000) and choose **Launch demo**, or open [the workspace](http://127.0.0.1:3000/app) directly. No environment file, account or provider key is needed. Dependencies and test browsers require a network connection for initial installation. Pages, fonts and data are local during use.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the production build on loopback port 3218 and shuts it down after testing. Run the build before browser tests. Use `npm start` to serve the build yourself on port 3000.

## Project map

| Path | Responsibility |
| --- | --- |
| src/app/(marketing) | Public header, home and product/information pages |
| src/app/app | Workspace shell, overview and statically generated module routes |
| src/features | Module definitions and overview composition |
| src/components | Shared brand, surface primitives, navigation, schematic and sample table |
| src/lib/routes.ts | Typed catalog used for navigation, static parameters and metadata |
| src/lib/demo-data | Pure seeded synthetic activity generator |
| src/lib/repositories | Read contract and in-memory implementation |
| src/lib/security | Schema validation for benign preferences |
| src/types, src/styles | Shared domain types, tokens and responsive layout rules |
| tests/unit, tests/e2e | Vitest domain checks and Playwright production-route checks |

Settings saves a versioned appearance preference in this browser. Storage failures fall back to an in-session choice. The demo repository returns isolated sample records. No endpoint receives tool traffic, issues credentials, executes agents or classifies content.

Read [project rules](AGENTS.md), [product scope](docs/product-spec.md), [routes](docs/routes.md), [design system](docs/design-system.md) and the [competitive benchmark](docs/competitive-benchmark.md) before extending a module.

### Enterprise gateway demo

Open `/app/settings#enterprise` and choose **Connectors** to register a sample secret provider and install a connector. Use **Networks** to create an allowlist and start the simulated agent before running a private call. In **Audit and exports**, enable a destination, capture a sample event, then advance the clock to preview delivery. Download the signed bundle to inspect its public key, records, hashes and signatures offline. The verifier is exported from `src/lib/security/signed-record.ts`. Each organization has its own page-session state and keys.

### Hosted connectors and virtual MCPs

Open [Hosted runtime](http://localhost:3220/app/settings#hosted) to add a sample hosted connector, stage its descriptor and run a health check. The serving revision stays live until a replacement passes. A failed candidate can be retried. For a declared environment name, open the ten-minute submission link in a second tab of the same browser. Keep the issuing Settings page open. The recipient selector simulates a member session and the form supplies a fixture.

Generate a descriptor with `npm run --silent hosted:demo -- --artifact research-demo --transport stdio --with pandas --per-user-env SAMPLE_TOKEN`. Paste its JSON into the deployment descriptor. The CLI also accepts `--source`, `--startup-command`, `--global-env`, `--private-network-id`, `--path`, `--port` and `--replicas`.

In the [Virtual MCP store](http://localhost:3220/app/settings#store), create a virtual MCP, install a notes fixture, attach it and publish its manifest. The inspector lists namespaced tools and runs synthetic calls. To try a two-person approval, enable organization access, per-call approval and a different approver in bundle settings. Request as Morgan, approve as River and switch back to Morgan to select and consume the approval. The Access panel also supports individual and group grants on each virtual MCP.

OAuth discovery, registration, code exchange, refresh rotation and stream frames run in a local protocol adapter. Its grant handles exist only within the current demo session. Hosted commands, network routing and Slack alerts are previews. The private-package adapter encrypts a generated registry fixture. The CLI prepares metadata only.

### Workloads, skills and gateway policies

Open [Workloads](http://localhost:3220/app/settings#workloads) to create a dedicated virtual MCP and try a bearer, client-credentials or signed federation fixture. [Skills library](http://localhost:3220/app/settings#skills) accepts synthetic Markdown and folder uploads and simulates signed repository sync. Attach a version to a virtual MCP to browse and read it through the local protocol inspector. Script files are served as text.

[Patch Guard](http://localhost:3220/app/settings#guard) compares request and response decisions and groups open findings. [Gateway policies](http://localhost:3220/app/settings#policies) exercises rules, stacked in-memory token buckets, and six editable JavaScript middleware templates. Middleware runs in a fresh, bounded QuickJS runtime. Its fetch function only returns local fixtures for explicitly allowed demo domains. External issuers, classifiers, repositories and provider services are simulated. Settings state lasts for the page session.

The Redis-compatible token-bucket Lua script has an offline contract test. The running browser demo uses the synchronous in-memory adapter.

### Inference, monitoring and coworker fixtures

Open [LLM inference](http://localhost:3220/app/settings#inference), enable the gateway, save the sample policy and send a request. Use **Monitor hooks** to rotate a demo hook key and replay an event with the same session identifier. **Activity explorer** shows signed events, separate spend and client usage, and session traces. Stay on Settings and use the section buttons to share one in-memory organization.

The rollout preview generates local scripts under a demo folder. Use `node scripts/llm-demo.mjs config --policy research` for a sample helper configuration. The CLI login and helper commands print ephemeral standalone fixtures. The interactive device flow and SDK handles live inside the current browser session.

**Coworker studio** accepts a managed JSON descriptor or a sample legacy YAML descriptor linked to an existing virtual MCP. Use secret references such as `{{secrets.DEMO}}`. Trigger previews queue synthetic work. Select **Process next run** to advance a branch queue. Recurring and one-time schedules enqueue work while Settings is open. Git memory and generated workflows are session-local previews.

### Automation demo

Open [Chat automation](http://localhost:3000/app/settings#automation) to set up the sample Slack app, send a mention and run or stop the sandbox. Inspect the simulated pull request and transcript. Join the demo Teams channel to decide a sample approval. [Admin tools](http://localhost:3000/app/settings#admin) lets you plan and apply a sample manifest and preview a guard override.

These are disposable simulations. Use fictional data only. Coworker transcripts are exempt from simulated audit retention and zero data retention. Reloading Settings resets the session. See [local API routes](docs/routes.md#local-automation-demo) for the separate HTTP demo.

## Local gateway catalog

Use Node 24 and run `npm run seed` to create or refresh the SQLite catalog at `.tracefold/demo.sqlite`. The first dashboard request also initializes it. Repeating the command preserves the organization's existing defaults. Browser tests use an isolated in-memory database.

1. Open [MCP Gateway](http://localhost:3000/app/mcp) and run the preselected addition to get 42. Preview a catalog source, select tools and install. Convert a fictional OpenAPI document to try a typed REST fixture.
2. Open [LLM Gateway](http://localhost:3000/app/llm), choose a provider simulation and send a sample prompt. The signed event and price estimate appear with the response.
3. Browse the [marketplace](http://localhost:3000/app/agents/skills), [create an identity](http://localhost:3000/app/agents) and use Test run. Review the steps in [Agent Monitor](http://localhost:3000/app/monitor/activity).

The server saves fictional organization names, catalog defaults, enabled provider fixtures, installations and quick-launch identities. Generated API tools, activity and signing keys live in the running process. Settings uses a separate page-local sandbox with the same initial fixtures. New organization names and regions created there also initialize the SQLite catalog. Choose the organization in a gateway workspace to use its catalog.

Model names, contexts and token prices are illustrative snapshots including historical aliases. Estimates use input and output rates per million tokens and round to the nearest microdollar. They omit caching, tier and region adjustments. Reference pages include [OpenAI](https://developers.openai.com/api/docs/pricing), [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [Fireworks](https://fireworks.ai/pricing) and [OpenRouter](https://openrouter.ai/anthropic/claude-sonnet-4.6). No billable requests are made.

## Workspace walkthrough

In LLM Providers, test a fixture and select its enabled models. Open LLM Policies to set caps and access, then send a prompt from LLM Gateway. Follow its signed record link to Agent Monitor. In MCP Gateway, use Add Custom MCP to preview a sample server, install a connector and run a tool. For hosted servers, enter only synthetic variable names and submit generated fixtures through the one-use links.

Agent Identities and Coworker Agents share the catalog-backed test runner. Slack and GitHub are manual event simulations. The skills.sh directory, install counts, and audit details are local examples. The setup dialogs generate preview commands for this repository. Never enter credentials or confidential documents. See [workspace controls](docs/catalog-api.md#workspace-controls).
