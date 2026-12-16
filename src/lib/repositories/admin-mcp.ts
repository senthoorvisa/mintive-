import { z } from "zod";
import { access, effective } from "./enterprise-demo";
import type { Organization } from "@/lib/demo-data/organizations";
import type { createAuditDemo } from "./audit-demo";
import type { createVirtualMcp } from "./virtual-mcp";
import { catalog, type createConnectorDemo } from "./connector-demo";
import { challenge, createBundleOAuth } from "./bundle-oauth";
import { ruleSchema, phases } from "./policy-rules";
import { middlewareSchema } from "./middleware-demo";
import { canonical } from "@/lib/security/signed-record";
const id = z.string().regex(/^[\w.-]{1,100}$/),
  vmcpId = id,
  name = z.string().regex(/^[\w .-]{1,100}$/);
const empty = z.strictObject({}),
  connector = z.strictObject({ id }),
  context = z.strictObject({
    bundle: id,
    connector: id,
    tool: id,
    value: z.string().max(512),
  });
const schemas = {
  start_onboarding: z.strictObject({ vmcpId: vmcpId.optional() }),
  search_catalog: z.strictObject({ query: z.string().default("") }),
  inspect_connector_requirements: z.strictObject({ name: z.enum(catalog) }),
  install_catalog_connector: z.strictObject({ name: z.enum(catalog) }),
  add_remote_mcp_server: z.strictObject({
    name,
    url: z.string().regex(/^https:\/\/[\w.-]+\.test(?:\/[\w/-]*)?$/),
    network: id.optional(),
  }),
  deploy_hosted_connector: z.strictObject({
    name,
    artifact: id,
    network: id.nullable(),
    environment: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/)).default([]),
  }),
  get_hosted_connector_status: connector,
  restart_hosted_connector: connector,
  list_ready_private_networks: empty,
  get_secret_submission_link: z.strictObject({ id, name: id }),
  list_vmcp_tools: z.strictObject({ vmcpId }),
  set_tool_enabled: z.strictObject({ vmcpId, tool: id, enabled: z.boolean() }),
  update_vmcp_metadata: z.strictObject({
    vmcpId,
    display: name,
    description: z.string().max(256),
  }),
  create_gateway_middleware: middlewareSchema.omit({ source: true }),
  create_rule: ruleSchema,
  test_gateway_middleware: context.extend({ id }),
  rollback_gateway_middleware: z.strictObject({
    id,
    version: z.number().int().positive(),
  }),
  test_rule: context.extend({ phase: z.enum(phases) }),
  list_mint_guard_findings: empty,
  set_mint_guard_override: z.strictObject({
    connector: id,
    direction: z.enum(["Request", "Response"]),
    mode: z.enum(["inherit", "off", "monitoring", "enforcing"]),
    preview: z.boolean(),
    confirmation_token: z.uuid().optional(),
  }),
};
export type AdminTool = keyof typeof schemas;
type Caller = { oauth: string } | { workload: string; bundle: string };
export function createAdminMcp(
  org: Organization,
  v: ReturnType<typeof createVirtualMcp>,
  gateway: ReturnType<typeof createConnectorDemo>,
  audit: ReturnType<typeof createAuditDemo>,
  now: () => number,
) {
  const resource =
    org.resources.push({ name: "Admin MCP", entire: false, grants: [] }) - 1;
  const oauth = createBundleOAuth("admin", now, (actor) =>
    access(org, resource, actor) === "can_edit"
      ? org.members.find((m) => m.id === actor)?.version
      : undefined,
  );
  const owners = new Map<string, string>(),
    pending = new Map<
      string,
      { actor: string; hash: string; expires: number }
    >();
  const g = v.governance;
  async function principal(c: Caller) {
    if ("oauth" in c) return oauth.principal(c.oauth);
    const a = await g.agents.resolve(c.workload, c.bundle),
      owner = owners.get(a.id);
    if (!owner || access(org, resource, owner) !== "can_edit")
      throw Error("Staging access denied.");
    return owner;
  }
  const ready = () => gateway.listReadyPrivateNetworks(org.id);
  function network(n?: string | null) {
    if (n && !ready().some((r) => r.id === n))
      throw Error("Select a ready network.");
    return n ?? "";
  }
  return {
    schema: (tool: AdminTool) => z.toJSONSchema(schemas[tool], { io: "input" }),
    oauth,
    resource,
    grant(actor: string, agent: string, owner: string) {
      if (
        !effective(org, actor).has("*") ||
        !g.agents.state(agent) ||
        access(org, resource, owner) !== "can_edit"
      )
        throw Error("Explicit owner required.");
      owners.set(agent, owner);
    },
    async login(actor: string) {
      const redirect = "demo://client/admin",
        client = oauth.register(redirect),
        verifier = crypto.randomUUID() + crypto.randomUUID();
      const code = oauth.authorize(
        client,
        redirect,
        actor,
        await challenge(verifier),
        "S256",
      );
      return {
        oauth: (await oauth.exchange(code, client, redirect, verifier)).access,
      };
    },
    async list(c: Caller) {
      await principal(c);
      return Object.keys(schemas);
    },
    async call(
      c: Caller,
      tool: AdminTool,
      input: unknown = {},
    ): Promise<unknown> {
      const actor = await principal(c),
        rights = effective(org, actor);
      function requireScope(scope: string) {
        if (!rights.has("*") && !rights.has("org:" + scope + ":manage"))
          throw Error("Permission required.");
      }
      if (!Object.hasOwn(schemas, tool)) throw Error("Unknown tool.");
      if (
        /"(?:[^"]*_)?(?:secret|password|token|authorization|api[_-]?key|credential)"\s*:|Bearer |patch_adm_|sk-[a-z0-9]{12}/i.test(
          JSON.stringify(input, (key, value) =>
            key === "confirmation_token" ? undefined : value,
          ),
        )
      )
        throw Error("Use a browser submission link.");
      const ctx = (a: z.infer<typeof context>) => ({
        actor,
        bundle: a.bundle,
        connector: a.connector,
        tool: a.tool,
        clientIp: "192.0.2.1",
      });
      const bundles = v.store(actor);
      switch (tool) {
        case "start_onboarding": {
          const { vmcpId } = schemas[tool].parse(input);
          if (vmcpId) {
            if ("workload" in c && c.bundle !== vmcpId)
              throw Error("Bundle scope mismatch.");
            const b = bundles.find((b) => b.slug === vmcpId);
            if (!b) throw Error("Unknown virtual MCP.");
            return {
              guidance: "Review connector access for " + b.display,
              url: "/app/settings#store",
              connectors: b.connectors,
            };
          }
          return {
            guidance: v.connectorIds().length
              ? bundles.length
                ? "Review tool permissions"
                : "Create a virtual MCP"
              : "Install a connector",
            connectors: v.connectorIds().length,
            bundles: bundles.length,
            urls: [
              "/app/settings#connectors",
              "/app/settings#store",
              "/app/settings#workloads",
            ],
          };
        }
        case "search_catalog": {
          const a = schemas[tool].parse(input);
          return catalog.filter((n) =>
            n.toLowerCase().includes(a.query.toLowerCase()),
          );
        }
        case "inspect_connector_requirements":
          return {
            ...schemas[tool].parse(input),
            mode: "Managed OAuth",
            setup: "/app/settings#connectors",
          };
        case "list_vmcp_tools":
          return v.inventory(schemas[tool].parse(input).vmcpId, actor);
        case "set_tool_enabled": {
          const a = schemas[tool].parse(input);
          return v.curate(a.vmcpId, a.tool, a.enabled, actor, "bundle");
        }
        case "update_vmcp_metadata": {
          const a = schemas[tool].parse(input),
            b = bundles.find((b) => b.slug === a.vmcpId);
          if (!b) throw Error("Unknown virtual MCP.");
          return v.configure(b.slug, actor, {
            display: a.display,
            description: a.description,
            instructions: b.instructions,
            entire: b.entire,
            ttl: b.ttl,
            approval: b.approval,
            separate: b.separate,
          });
        }
      }
      if (/connector|network|remote|submission/.test(tool))
        requireScope("connectors");
      else requireScope("guardrails");
      switch (tool) {
        case "install_catalog_connector":
          return gateway.install({
            name: schemas[tool].parse(input).name,
            url: "https://catalog.example.test/mcp",
            mode: "Managed OAuth",
          });
        case "add_remote_mcp_server": {
          const a = schemas[tool].parse(input);
          return gateway.install({
            ...a,
            network: network(a.network),
            mode: "Shared API key",
          });
        }
        case "list_ready_private_networks":
          empty.parse(input);
          return ready();
        case "deploy_hosted_connector": {
          const a = schemas[tool].parse(input),
            n = network(a.network);
          if (new Set(a.environment).size !== a.environment.length)
            throw Error("Duplicate environment name.");
          const id = gateway.install({
            name: a.name,
            url: "https://hosted.example.test/mcp",
            kind: "Hosted",
            network: n,
            mode: "Shared API key",
          });
          const rev = v.hosted.stage(id, {
            source: "Image",
            artifact: a.artifact,
            transport: "stdio",
            globalEnv: a.environment,
            network: n,
          });
          await v.hosted.check(id, rev, true);
          return id;
        }
        case "get_hosted_connector_status":
          return v.hosted.inspect(connector.parse(input).id);
        case "restart_hosted_connector":
          return v.hosted.restart(connector.parse(input).id);
        case "get_secret_submission_link": {
          const a = schemas[tool].parse(input);
          return v.hosted.submission(a.id, a.name, actor);
        }
        case "create_gateway_middleware":
          return g.middleware.save(schemas[tool].parse(input));
        case "create_rule":
          return g.rules.save(schemas[tool].parse(input));
        case "test_gateway_middleware": {
          const a = schemas[tool].parse(input);
          return g.middleware.dryrun(a.id, ctx(a), a.value);
        }
        case "rollback_gateway_middleware": {
          const a = schemas[tool].parse(input);
          return g.middleware.pin(a.id, a.version);
        }
        case "test_rule": {
          const a = schemas[tool].parse(input);
          return g.rules.evaluate(ctx(a), a.phase, a.value);
        }
        case "list_mint_guard_findings":
          empty.parse(input);
          return g.guard.view().records;
        case "set_mint_guard_override": {
          if (!("oauth" in c)) throw Error("Human confirmation required.");
          const a = schemas[tool].parse(input);
          if (!v.connectorIds().includes(a.connector))
            throw Error("Unknown connector.");
          const diff = {
            connector: a.connector,
            direction: a.direction,
            before: g.guard.getOverride(a.connector, a.direction),
            after: a.mode,
          };
          const hash = await challenge(canonical(diff));
          if (a.preview) {
            const token = crypto.randomUUID();
            pending.set(token, { actor, hash, expires: now() + 60000 });
            return { diff, confirmation_token: token };
          }
          const token = a.confirmation_token ?? "",
            p = pending.get(token);
          if (
            !p ||
            p.actor !== actor ||
            p.hash !== hash ||
            p.expires <= now() ||
            oauth.principal(c.oauth) !== actor ||
            g.guard.getOverride(a.connector, a.direction) !== diff.before
          )
            throw Error("Preview and confirm this change first.");
          pending.delete(token);
          await audit.ingest("guard.override.confirmed", actor, {
            ...diff,
            hash,
          });
          g.guard.override(actor, a.connector, a.direction, a.mode);
          return diff;
        }
      }
    },
  };
}
