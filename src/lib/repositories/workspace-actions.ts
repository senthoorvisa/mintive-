import { z } from "zod";
import { defaults, modelCatalog } from "../demo-data/catalog";
import type { Environment } from "./enterprise-session";
import type { repository } from "./catalog-db";
import { skillFixture } from "./skill-library";
import { microcents } from "./model-gateway";
import { hooks } from "./hook-ingress";
import { rollout, managers } from "./rollout-demo";
import { validateArgs } from "./openapi-tools";
import { hostedSpec } from "@/types/hosted-demo";
import { customSchema, remoteTools } from "./workspace-custom";
const actor = "river",
  id = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  user = z.enum(["river", "morgan"]),
  usd = z.number().min(0).max(1000000).multipleOf(0.000001);
const policy = z.strictObject({
  id,
  name: z.string().trim().min(1).max(70),
  models: z.array(z.string()).min(1),
  default_model: z.string(),
  monthly_budget_usd: usd,
  default_per_user_cap_usd: usd.nullable(),
  overrides: z.partialRecord(user, usd),
  access: z.partialRecord(user, z.enum(["can_edit", "can_use"])),
});
const settings = z.strictObject({
  approval: z.boolean(),
  ttl: z.number().int().min(30).max(86400),
  rate: z.number().int().min(1).max(100000),
  period: z.enum(["minute", "hour", "day"]),
});
const file = z.strictObject({ path: z.string(), text: z.string() });
const skill = z.strictObject({
  files: z.array(file).min(1),
  repo: z.string().default(""),
});
const starter = {
  id: defaults.policy,
  name: defaults.policyName,
  models: modelCatalog.map((m) => m.id),
  default_model: modelCatalog[0].id,
  monthly_budget_usd: 100,
  default_per_user_cap_usd: null,
  overrides: {},
  access: { river: "can_edit", morgan: "can_use" },
} satisfies z.infer<typeof policy>;
export function workspaceActions(
  env: Environment,
  store: ReturnType<typeof repository>,
  enabled: () => string[],
) {
  const { virtual: v, llm, audit, gateway, organization: org } = env,
    g = v.governance;
  const policies = new Map<string, z.infer<typeof policy>>();
  const list = <T>(kind: string) => store.list<T>(org.id, kind);
  const put = (kind: string, key: string, value: unknown) =>
    store.put(org.id, kind, key, value);
  function savePolicy(input: unknown, save = true) {
    const a = policy.parse(input);
    if (
      !a.models.includes(a.default_model) ||
      a.models.some(
        (m) =>
          !modelCatalog.some((x) => x.id === m) ||
          (save && !enabled().includes(m)),
      )
    )
      throw Error("Choose enabled models and include the default.");
    const previous = llm.list(actor).find((p) => p.id === a.id);
    llm.save(actor, {
      id: a.id,
      allowed: a.models,
      defaultModel: a.default_model,
      provider: "OpenAI-compatible",
      budget: microcents(String(a.monthly_budget_usd)),
      cap:
        a.default_per_user_cap_usd === null
          ? null
          : microcents(String(a.default_per_user_cap_usd)),
      overrides: Object.fromEntries(
        Object.entries(a.overrides).map(([k, value]) => [
          k,
          microcents(String(value)),
        ]),
      ),
      agents: previous?.agents ?? [],
    });
    const p = llm.list(actor).find((p) => p.id === a.id)!;
    a.access.river = "can_edit";
    org.resources[p.resource].grants = Object.entries(a.access).map(
      ([id, level]) => ({ id, level, type: "user" }),
    );
    policies.set(a.id, a);
    if (save) put("policy", a.id, a);
  }
  for (const p of list<typeof starter>("policy"))
    savePolicy({ ...starter, ...p }, false);
  function bundleSettings(input: unknown, save = true) {
    const a = settings.parse(input);
    const b = v.store(actor).find((x) => x.slug === defaults.vmcp)!;
    v.configure(defaults.vmcp, actor, {
      display: b.display,
      description: b.description,
      instructions: b.instructions,
      entire: b.entire,
      approval: a.approval,
      ttl: a.ttl,
      separate: false,
    });
    g.limits.set({
      id: "demo-rate",
      target: "*",
      limit: a.rate,
      period: a.period,
      applies_to: "each_caller",
      mode: "enforce",
      on_unavailable: "block",
    });
    if (save) put("bundle-settings", "team", a);
  }
  for (const a of list("bundle-settings")) bundleSettings(a, false);
  for (const x of list("local-skill")) {
    const a = skill.parse(x);
    if (
      a.files.some((f) =>
        /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[a-zA-Z0-9_-]{20,}|(?:password|api[_-]?key|token|secret)\s*[:=]\s*\S+)/i.test(
          f.text,
        ),
      )
    )
      throw Error("Remove credentials from sample files.");
    const name = g.skills.create(actor, a.files, undefined, a.repo);
    const revisions = list<{ name: string; count: number }>("revisions").find(
      (r) => r.name === name,
    );
    if (a.repo && revisions)
      for (let i = 2; i <= revisions.count; i++)
        g.skills.restoreRevision(actor, name, i);
  }
  const network = gateway.createNetwork("Demo private network", [
    "custom.example.test",
  ]);
  gateway.startAgent(network);
  const hosted = new Set<string>();
  async function custom(input: unknown) {
    const a = customSchema.parse(input),
      tools = remoteTools(a);
    if (a.preview) return { name: a.name, tools, simulated: true };
    const selected = tools.filter((t) => a.tools?.includes(t.name));
    if (!selected.length) throw Error("Select a tool first.");
    const alias = "custom-" + crypto.randomUUID().slice(0, 8),
      n = a.network || a.auth === "Private Network" ? network : "";
    const spec = a.hosted
      ? hostedSpec.parse({
          source: "CLI bundle",
          artifact: "demo",
          transport: "stdio",
          startup: a.source,
          network: n,
          globalEnv: a.globalEnv,
          personalEnv: a.personalEnv,
        })
      : null;
    const mode =
      a.auth === "Per-User OAuth"
        ? "Managed OAuth"
        : a.auth === "Service Account"
          ? "Service account OAuth"
          : a.auth === "Secret Provider"
            ? "External provider"
            : "Shared API key";
    const connector = gateway.install({
      name: a.name,
      url: "https://custom.example.test/mcp",
      kind: spec ? "Hosted" : "Remote",
      mode,
      network: n,
      prefix: a.prefix,
      provider:
        mode === "External provider"
          ? gateway.register("AWS Secrets Manager")
          : "",
    });
    if (mode === "Managed OAuth") gateway.connectUser(connector, actor);
    if (spec) {
      const rev = v.hosted.stage(connector, spec);
      await v.hosted.check(connector, rev, true);
      hosted.add(connector);
    }
    v.publish(
      connector,
      { instructions: "Local simulation", tools: selected },
      actor,
    );
    v.attach(defaults.vmcp, connector, alias, actor);
    v.registerLocal(connector, (name, args) => {
      validateArgs(selected.find((t) => t.name === name)!.inputSchema, args);
      return { simulated: true, source: a.name, name, args };
    });
    return { alias };
  }
  const hookKey = env.hooks.rotate(actor);
  return {
    snapshot() {
      gateway.pulse();
      return {
        region: org.region,
        policies: [...policies.values()],
        enabled: enabled(),
        inventory: v.inventory(defaults.vmcp, actor),
        rate: g.limits.list().find((x) => x.id === "demo-rate")!,
        bundle: v.store(actor).find((b) => b.slug === defaults.vmcp)!,
        hosted: [...hosted].map((id) => ({
          id,
          name: gateway.snapshot().connectors.find((c) => c.id === id)!.name,
          missing: v.hosted.readiness(id, actor).missing,
        })),
        versions: g.skills
          .library(actor)
          .map((s) => ({ name: s.name, version: s.current, repo: s.repo })),
        events: audit
          .read(actor)
          .slice(-300)
          .reverse()
          .map((r) => ({
            id: r.id,
            event: r.event,
            actor: r.actor,
            time: r.time,
            meta: r.metadata ?? {},
          })),
        guard: g.guard.mode(),
        findings: g.guard.view().records,
        rules: g.rules.list(),
        approvals: v.approvals
          .list()
          .filter((a) => a.status === "created" && a.expires > env.now()),
      };
    },
    async action(op: string, input: unknown) {
      switch (op) {
        case "policy":
          savePolicy(input);
          break;
        case "bundle":
          bundleSettings(input);
          break;
        case "toggle": {
          const a = z
            .strictObject({ name: z.string(), enabled: z.boolean() })
            .parse(input);
          v.curate(defaults.vmcp, a.name, a.enabled, actor, "bundle");
          put("tool-toggle", a.name, a);
          break;
        }
        case "request": {
          const a = z
            .strictObject({ name: z.string(), arguments: z.json() })
            .parse(input);
          return {
            id: await v.request(defaults.vmcp, actor, a.name, a.arguments),
          };
        }
        case "decide": {
          const a = z
            .strictObject({ id: z.uuid(), allow: z.boolean() })
            .parse(input);
          await v.decide(a.id, actor, a.allow);
          break;
        }
        case "custom":
          return custom(input);
        case "link": {
          const a = z
            .strictObject({ id: z.uuid(), name: z.string() })
            .parse(input);
          return { link: v.hosted.submission(a.id, a.name, actor) };
        }
        case "submit":
          v.hosted.submit(
            z.strictObject({ link: z.string() }).parse(input).link,
            actor,
          );
          break;
        case "skill": {
          const a = skill.parse(input);
          if (
            a.files.some((f) =>
              /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[a-zA-Z0-9_-]{20,}|(?:password|api[_-]?key|token|secret)\s*[:=]\s*\S+)/i.test(
                f.text,
              ),
            )
          )
            throw Error("Remove credentials from sample files.");
          const name = g.skills.create(actor, a.files, undefined, a.repo);
          put("local-skill", name, a);
          return { name };
        }
        case "github": {
          const a = z
            .strictObject({
              name: id,
              repo: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
            })
            .parse(input);
          const old = g.skills.library(actor).find((s) => s.name === a.name);
          if (old) {
            if (old.repo !== a.repo) throw Error("Repository mismatch.");
            await g.skills.sync(actor, a.name);
            put("revisions", a.name, { name: a.name, count: old.current + 1 });
          } else {
            const files = skillFixture(a.name);
            g.skills.create(actor, files, a.name, a.repo);
            put("local-skill", a.name, { files, repo: a.repo });
          }
          break;
        }
        case "sandbox": {
          const a = z
            .strictObject({
              id,
              scenario: z.enum(["clean", "flagged", "timeout", "error"]),
              text: z.string().max(1024),
            })
            .parse(input);
          return g.middleware.dryrun(
            a.id,
            {
              bundle: defaults.vmcp,
              actor,
              clientIp: "192.0.2.1",
              connector: "demo",
              tool: "demo__echo",
            },
            a.text,
            a.scenario,
          );
        }
        case "hook": {
          const a = z
            .strictObject({
              client: z.enum([
                "Claude Code",
                "Codex",
                "Cursor",
                "GitHub Copilot",
              ]),
              text: z.string().max(1024),
            })
            .parse(input);
          return env.hooks.receive(
            actor,
            org.region,
            { PATCH_ORG_KEY: hookKey },
            {
              harness: a.client,
              event: Object.keys(hooks[a.client])[0],
              text: a.text,
              session: crypto.randomUUID(),
              reportedTokens: Math.ceil(a.text.length / 4),
            },
          );
        }
        case "setup": {
          const a = z
            .strictObject({
              client: z.enum([
                "Claude Code",
                "Claude Desktop",
                "Codex",
                "ChatGPT Work",
                "OpenCode",
                "Agent SDKs",
                "Cursor",
                "GitHub Copilot",
              ]),
              policy: id,
              os: z.enum(["macOS", "Windows"]),
              manager: z.enum(managers),
            })
            .parse(input);
          return rollout(a.client, org.region, a.policy, a.os, a.manager);
        }
        case "record": {
          const { id } = z.strictObject({ id: z.uuid() }).parse(input);
          const evidence = await audit.bundle(actor),
            signed = evidence.records.find((s) => s.record.id === id);
          if (!signed) throw Error("Record expired or unavailable.");
          return { signed, publicKeyPem: evidence.publicKeyPem };
        }
        case "screen": {
          const a = z
            .strictObject({ mode: z.enum(["off", "monitoring", "enforcing"]) })
            .parse(input);
          g.guard.setMode(actor, a.mode);
          return {
            decision: await g.guard.screen(
              "demo",
              "echo",
              "Request",
              "injection",
              actor,
            ),
          };
        }
        case "triage": {
          const a = z
            .strictObject({
              id: z.uuid(),
              status: z.enum(["benign", "malicious"]),
            })
            .parse(input);
          await g.guard.triage(actor, [a.id], a.status, "Local review");
          break;
        }
        case "rule":
          g.rules.save(input);
          break;
        default:
          throw Error("Unknown workspace action.");
      }
      await audit.ingest("workspace." + op, actor);
      return { ok: true };
    },
  };
}
