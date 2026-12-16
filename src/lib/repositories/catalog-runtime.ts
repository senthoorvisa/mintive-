import { workspaceActions } from "./workspace-actions";
import { z } from "zod";
import {
  builtin,
  connectors,
  skills,
  defaults,
  modelCatalog,
  providerIds,
  harnessIds,
  efforts,
} from "../demo-data/catalog";
import { guardrails } from "../demo-data/guardrail-templates";
import { createSession, type Environment } from "./enterprise-session";
import { repository, seedPatchCatalogs, openCatalog } from "./catalog-db";
import { validateArgs, convertOpenAPI, sampleSpec } from "./openapi-tools";
import { skillCatalog, skillFixture } from "./skill-library";
import type { Json } from "@/lib/security/signed-record";
import { clients } from "./virtual-mcp";
const actor = "river";
const ref = z.string().regex(/^[\w-]{1,48}$/);
const baseUrl = z
  .string()
  .url()
  .refine((s) => {
    const u = new URL(s);
    return (
      ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      /^\/[\w./-]*$/.test(u.pathname)
    );
  });
const provider = z.strictObject({
  provider: z.enum(providerIds),
  preview: z.boolean().optional(),
  enabled: z.array(z.string()).min(1).optional(),
  base_url: baseUrl.optional(),
  credential: z.enum(["fixture", "seat", "none"]).default("fixture"),
});
const installed = z.strictObject({
  id: ref,
  vmcp: ref.default(defaults.vmcp),
  tools: z.array(z.string()).min(1).optional(),
});
const external = z.strictObject({
  name: z.string().regex(/^[\w -]{1,40}$/),
  vmcp: ref.default(defaults.vmcp),
  base_url: baseUrl,
  auth: z.enum(["none", "fixture"]).default("none"),
  spec: z.unknown().optional(),
  url: z.literal("https://notes.example.test/openapi.json").optional(),
});
const agentInput = z.strictObject({
  name: z.string().regex(/^[\w -]{1,40}$/),
  harness: z.enum(harnessIds),
  kind: z.enum(["identity", "coworker"]).default("identity"),
  allowed_tools: z.array(z.string()).optional(),
  pins: z.record(z.string(), z.number().int().positive()).default({}),
  triggers: z.array(z.enum(["Slack", "GitHub"])).default([]),
  model: z.string(),
  vmcp: ref.default(defaults.vmcp),
  skills: z.array(ref).max(12).default([]),
  effort: z.enum(efforts).optional(),
});
type Agent = z.infer<typeof agentInput> & { id: string };
type Connection = z.infer<typeof provider> & { id: string; models: string[] };
const directory = skillCatalog.map((s) => ({
  installs: s.installs,
  repo: s.repo,
  id: s.name,
  name: s.name,
  kind: "skills.sh" as const,
  markdown: skillFixture(s.name)[0].text,
}));
function createRuntime(
  org: string,
  store: ReturnType<typeof repository>,
  env: Environment,
) {
  const { virtual: v, llm, audit, gateway } = env,
    g = v.governance;
  g.limits.set({
    id: "demo-rate",
    target: "*",
    limit: 120,
    period: "minute",
    applies_to: "each_caller",
    mode: "enforce",
    on_unavailable: "block",
  });
  g.guard.setMode(actor, "monitoring");
  const models = store.catalog<(typeof modelCatalog)[number]>("ModelCatalog");
  const plugins = [
    ...store.catalog<(typeof connectors)[number]>("CatalogConnector"),
    ...store.catalog<(typeof skills)[number]>("WorkflowPlugin"),
    ...store.catalog<(typeof guardrails)[number]>("GuardrailPlugin"),
    ...directory,
  ];
  const active = new Set(["demo"]),
    identities = new Map<string, Agent>(),
    steps: { session: string; agent: string; step: string; time: number }[] =
      [];
  const connections = () => store.list<Connection>(org, "provider");
  function enabled() {
    const connected = connections();
    return models
      .filter(
        (m) =>
          !connected.some((c) => c.provider === m.provider) ||
          connected.some((c) => c.models.includes(m.id)),
      )
      .map((m) => m.id);
  }
  const controls = workspaceActions(env, store, enabled);
  function bundle(slug: string) {
    const b = v.store(actor).find((x) => x.slug === slug);
    if (!b) throw Error("Unknown vMCP.");
    return b;
  }
  function attach(
    slug: string,
    alias: string,
    name: string,
    tools: typeof builtin.tools,
    execute: (name: string, args: Json) => Json,
  ) {
    const b = bundle(slug);
    if (b.connectors.some((c) => c.alias === alias))
      throw Error("Connector already attached.");
    const id = gateway.install({
      name,
      url: "https://" + alias + ".example.test/mcp",
      mode: "Shared API key",
    });
    v.publish(
      id,
      { instructions: "Simulated connector. No external requests.", tools },
      actor,
    );
    v.attach(slug, id, alias, actor);
    v.registerLocal(id, (tool, args) => {
      const t = tools.find((x) => x.name === tool);
      if (!t) throw Error("Unknown tool.");
      validateArgs(t.inputSchema, args);
      return execute(tool, args);
    });
    return id;
  }
  function install(input: unknown, save = true) {
    const a = installed.parse(input),
      plugin = plugins.find((p) => p.id === a.id);
    if (!plugin) throw Error("Plugin unavailable.");
    bundle(a.vmcp);
    const target = a.vmcp + "/" + a.id;
    if (active.has(target) || a.id === "demo")
      return { installed: true, id: a.id };
    if (plugin.kind === "mcp") {
      const tools = plugin.tools.filter(
        (t) => !a.tools || a.tools.includes(t.name),
      );
      if (!tools.length || (a.tools && tools.length !== a.tools.length))
        throw Error("Select known tools.");
      attach(a.vmcp, a.id, plugin.name, tools, (tool, args) => ({
        simulated: true,
        tool,
        args,
        source: plugin.name,
      }));
    } else if (plugin.kind === "guardrail") {
      g.middleware.save({
        id: a.id,
        template: plugin.name,
        scope: "vmcp",
        target: a.vmcp,
        phase: "Pre",
        failure_mode: "fail_closed",
        ips: ["192.0.2.1"],
        allowed_domains: plugin.allowed_domains,
      });
    } else {
      if (!g.skills.library(actor).some((s) => s.name === a.id))
        g.skills.create(actor, [{ path: "SKILL.md", text: plugin.markdown }]);
      g.skills.attach(actor, a.id, "vmcp:" + a.vmcp, "latest");
    }
    active.add(target);
    if (save) store.put(org, "installation", target, a);
    return { id: a.id, installed: true };
  }
  function createAgent(input: Agent, save = true) {
    const { id, ...data } = input,
      a = agentInput.parse(data),
      b = bundle(a.vmcp),
      model = models.find((m) => m.id === a.model);
    const available = v.list(b.slug, actor, "Codex").map((t) => t.name);
    const allowed = a.allowed_tools ?? available;
    const library = g.skills.library(actor);
    if (
      !model ||
      (save &&
        (!enabled().includes(a.model) ||
          allowed.some((t) => !available.includes(t)) ||
          !llm
            .list(actor)
            .find((p) => p.id === defaults.policy)
            ?.allowed.includes(a.model))) ||
      a.skills.some(
        (name) =>
          !library.some(
            (s) =>
              s.name === name && (!a.pins[name] || s.current >= a.pins[name]),
          ),
      )
    )
      throw Error(
        "Choose accessible tools, skills and a model enabled in the engineering policy.",
      );
    const entry = {
      ...a,
      id,
      allowed_tools: allowed,
      effort: a.effort ?? model.effort,
    };
    v.attachAgent(actor, "agent:" + id, a.name, b.slug, allowed);
    llm.bindAgent(actor, defaults.policy, "agent:" + id);
    for (const s of a.skills)
      g.skills.attach(actor, s, "vmcp:" + id, a.pins[s] ?? "latest");
    identities.set(id, entry);
    if (save) store.put(org, "agent", id, entry);
    return entry;
  }
  for (const i of store.list(org, "installation")) install(i, false);
  for (const a of store.list<{ name: string; enabled: boolean }>(
    org,
    "tool-toggle",
  ))
    if (v.inventory(defaults.vmcp, actor).some((t) => t.name === a.name))
      v.curate(defaults.vmcp, a.name, a.enabled, actor, "bundle");
  for (const a of store.list<Agent>(org, "agent")) createAgent(a, false);
  async function sync(input: unknown) {
    const p = provider.parse(input);
    if (p.credential === "seat" && p.provider !== "anthropic")
      throw Error("Seat fixture requires Anthropic.");
    const id = p.credential === "seat" ? "claude-seat" : p.provider;
    if (p.credential !== "none")
      await (
        await env.vault.sealScopedFixture("provider:" + id)
      )();
    const discovered = models.filter((m) => m.provider === p.provider);
    if (p.preview) return { id, models: discovered, simulated: true };
    if (p.enabled?.some((m) => !discovered.some((x) => x.id === m)))
      throw Error("Unknown provider model.");
    const row = { ...p, id, models: p.enabled ?? discovered.map((m) => m.id) };
    store.put(org, "provider", id, row);
    return { ...row, models: discovered, simulated: true };
  }
  async function chat(
    prompt: string,
    model: string,
    session = crypto.randomUUID() as string,
    agent?: Agent,
    policy: string = defaults.policy,
    caller = actor,
  ) {
    if (!enabled().includes(model)) throw Error("Model disabled.");
    const identity = agent ? "agent:" + agent.id : caller;
    const workload = agent
      ? await g.agents.issueBearer(identity, 60)
      : undefined;
    const response = await llm.infer(
      policy,
      identity,
      "/v1/chat/completions",
      { input: prompt, model },
      { session, harness: agent?.harness ?? "Agent SDKs", workload },
    );
    if (!("choices" in response) || !response.choices)
      throw Error("No completion.");
    const record = audit
      .read(actor)
      .findLast(
        (r) => r.event === "llm.inference" && r.metadata?.session === session,
      );
    if (!record) throw Error("Missing signed record.");
    return {
      reply: response.choices[0].message.content,
      model,
      ...response.usage,
      cost_usd: Number(record.metadata?.cost) / 1000000,
      gateway_overhead_ms: record.metadata?.gateway_overhead_ms,
      audit_event_id: record.id,
      simulated: true,
    };
  }
  async function testTool(
    slug: string,
    tool: string,
    args: Json,
    approval = "",
    agent?: Agent,
    session: string = crypto.randomUUID(),
  ) {
    const trace: string[] = [],
      identity = agent ? "agent:" + agent.id : actor;
    gateway.pulse();
    const handle = agent ? await g.agents.issueBearer(identity, 60) : "";
    try {
      const reply = await v.call(
        slug,
        identity,
        tool,
        args,
        approval,
        handle,
        session,
        undefined,
        trace,
      );
      if (!reply.result) throw Error("Missing fixture connection.");
      await audit.ingest("tool.test.completed", identity, {
        session,
        tool,
        vmcp: slug,
      });
      trace.push("Signed audit");
      const record = audit
        .read(actor)
        .findLast(
          (r) =>
            r.metadata?.session === session &&
            r.event === "tool.test.completed",
        );
      return {
        result: reply.result.sampleResult,
        trace,
        audit_event_id: record?.id,
        simulated: true,
      };
    } catch (e) {
      await audit.ingest("tool.test.rejected", identity, {
        session,
        tool,
        vmcp: slug,
      });
      throw Object.assign(e instanceof Error ? e : Error("Call failed."), {
        trace,
      });
    }
  }
  return {
    action: controls.action,
    snapshot() {
      return {
        org,
        organizations: [
          "Atlas",
          "Boreal",
          ...store.list<{ id: string }>("_", "organization").map((t) => t.id),
        ],
        simulated: true,
        models,
        harnesses: harnessIds,
        efforts,
        providers: connections(),
        providerTypes: providerIds,
        agents: [...identities.values()],
        skills: g.skills.library(actor).map((s) => s.name),
        ...controls.snapshot(),
        vmcps: v
          .store(actor)
          .filter((b) => !identities.has(b.slug))
          .map((b) => ({
            id: b.slug,
            name: b.display,
            tools: v.list(b.slug, actor, "Codex"),
          })),
        steps,
      };
    },
    plugins(q: string, kind: string) {
      return plugins
        .filter(
          (p) =>
            (!kind || p.kind === kind) &&
            [p.id, p.name, "category" in p ? p.category : ""]
              .join(" ")
              .toLowerCase()
              .includes(q.toLowerCase()),
        )
        .map((p) => ({
          ...p,
          installed: active.has(p.id) || active.has(defaults.vmcp + "/" + p.id),
        }));
    },
    install,
    sync,
    resync(id: string) {
      const c =
        connections().find((x) => x.id === id) ??
        connections().find((x) => x.provider === id);
      if (!c) throw Error("Connect the provider first.");
      return sync({
        provider: c.provider,
        base_url: c.base_url,
        credential: c.credential,
        enabled: c.models,
      });
    },
    chat,
    testTool,
    discover(input: unknown) {
      const d = z
        .strictObject({
          source: z.string().max(256),
          transport: z.enum(["http", "sse", "stdio", "docker"]).optional(),
          auth: z.literal("fixture").optional(),
        })
        .parse(input);
      const p = plugins.find(
        (x) =>
          x.kind === "mcp" &&
          (x.source === d.source ||
            x.id === d.source ||
            d.source === "docker://demo/" + x.id),
      );
      if (!p || p.kind !== "mcp")
        throw Error("Use a catalog source. External discovery is disabled.");
      return {
        id: p.id,
        name: p.name,
        instructions: "Simulated handshake. Choose the tools to install.",
        tools: p.tools,
        resources: [],
        handshake: ["initialize", "tools/list", "resources/list"],
        simulated: true,
      };
    },
    convert(input: unknown) {
      const a = external.parse(input);
      const { tools, operations } = convertOpenAPI(a.url ? sampleSpec : a.spec);
      const alias = "api-" + crypto.randomUUID().slice(0, 8);
      const id = attach(a.vmcp, alias, a.name, tools, (tool, args) => ({
        simulated: true,
        ...operations[tool],
        base_url: a.base_url,
        args,
      }));
      return { id, alias, tools, simulated: true };
    },
    configs(slug: string, port: string) {
      bundle(slug);
      const url =
        "http://localhost" +
        (port ? ":" + port : "") +
        "/api/mcp-gateway/vmcps/" +
        slug +
        "/mcp?org=" +
        encodeURIComponent(org);
      return clients.map((client) => ({
        client,
        url,
        localOnly: true,
        snippet:
          client === "Claude Code"
            ? "claude mcp add --transport http " + slug + " " + url
            : client === "Codex"
              ? "codex mcp add " + slug + " --url " + url
              : client === "Cursor"
                ? JSON.stringify({ mcpServers: { [slug]: { url } } })
                : client === "Claude Desktop"
                  ? JSON.stringify({
                      mcpServers: { [slug]: { type: "http", url } },
                    })
                  : JSON.stringify({ name: slug, url, transport: "http" }),
      }));
    },
    async agentApproval(id: string, prompt: string) {
      const a = identities.get(id);
      if (!a) throw Error("Unknown agent.");
      const token = await g.agents.issueBearer("agent:" + id, 60);
      return {
        id: await v.requestAgent(token, a.vmcp, "demo__echo", {
          message: prompt,
        }),
      };
    },
    quick(input: unknown) {
      return createAgent({
        ...agentInput.parse(input),
        id: "quick-" + crypto.randomUUID().slice(0, 12),
      });
    },
    async run(
      id: string,
      prompt: string,
      emit: (step: string) => void,
      trigger = "Manual",
      approval = "",
    ) {
      const a = identities.get(id);
      if (!a) throw Error("Unknown agent.");
      const session = crypto.randomUUID();
      async function step(step: string) {
        await audit.ingest("agent_monitor.hook", "agent:" + id, {
          session,
          harness: a!.harness,
          source: "Agent Monitor",
          hook: step,
          outcome: "allow",
        });
        steps.unshift({ step, agent: id, session, time: Date.now() });
        steps.splice(100);
        emit(step);
      }
      if (trigger !== "Manual" && !a.triggers.some((t) => t === trigger))
        throw Error("Trigger disabled.");
      await step(trigger + " · Started " + a.harness + " · " + a.effort);
      for (const skill of a.skills) {
        await g.skills.read(
          "agent:" + id,
          "vmcp:" + id,
          "skill://" + skill + "/SKILL.md",
          true,
        );
        await step("Loaded " + skill);
      }
      let text = prompt;
      if (a.allowed_tools?.includes("demo__echo")) {
        const tool = await testTool(
          a.vmcp,
          "demo__echo",
          { message: prompt },
          approval,
          a,
          session,
        );
        await step("Echo completed through " + a.vmcp);
        text = String(tool.result);
      }
      const result = await chat(text, a.model, session, a);
      await step("Completed " + a.model);
      return { ...result, session };
    },
  };
}
function setup() {
  const db = openCatalog(
    process.env.TRACEFOLD_E2E === "1" ? ":memory:" : undefined,
  );
  seedPatchCatalogs(db);
  const store = repository(db),
    session = createSession(true);
  const cache = new Map<string, ReturnType<typeof createRuntime>>();
  const organizations = store.list<{ id: string; region: "US" | "EU" }>(
    "_",
    "organization",
  );
  for (const org of organizations) session.add(org.id, org.region);
  function register(input: unknown) {
    const org = z
      .strictObject({
        id: z
          .string()
          .trim()
          .regex(/^[a-zA-Z][a-zA-Z0-9 -]{1,31}$/),
        region: z.enum(["US", "EU"]),
      })
      .parse(input);
    const existing = session.tenants.find(
      (t) => t.id.toLowerCase() === org.id.toLowerCase(),
    );
    if (existing && (existing.region !== org.region || existing.id !== org.id))
      throw Error("Organization already exists with different settings.");
    if (!existing) {
      if (session.tenants.length >= 32)
        throw Error("Demo organization limit reached.");
      session.add(org.id, org.region);
      store.put("_", "organization", org.id, org);
    }
    store.bootstrapOrganizationDefaults(org.id);
    return org;
  }
  function get(org: string) {
    const index = session.tenants.findIndex((t) => t.id === org);
    if (index < 0) throw Error("Unknown organization.");
    store.bootstrapOrganizationDefaults(org);
    if (!cache.has(org))
      cache.set(org, createRuntime(org, store, session.environments[index]));
    return cache.get(org)!;
  }
  return { get, register };
}
let runtime: ReturnType<typeof setup> | undefined;
export function catalogRuntime(org = "Atlas") {
  runtime ??= setup();
  return runtime.get(org);
}

export function registerOrganization(input: unknown) {
  runtime ??= setup();
  return runtime.register(input);
}
