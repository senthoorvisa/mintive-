import { createGovernance } from "./governance";
import { verifyHostedReceipt } from "@/lib/security/hosted-bridge";
import type { Organization } from "@/lib/demo-data/organizations";
import { access, effective } from "./enterprise-demo";
import { createManifestRegistry, type Manifest } from "./manifest-demo";
import { createApprovals } from "./call-approvals";
import { createBundleOAuth } from "./bundle-oauth";
import { createHostedRuntime } from "./hosted-runtime";
import type { createConnectorDemo } from "./connector-demo";
import type { Json } from "@/lib/security/signed-record";

type Gateway = ReturnType<typeof createConnectorDemo>;
export const clients = [
  "Claude Desktop",
  "Claude Code",
  "Cursor",
  "Codex",
  "ChatGPT",
  "Microsoft 365 Copilot",
] as const;
type Bundle = {
  slug: string;
  display: string;
  description: string;
  instructions: string;
  resource: number;
  attachments: Map<string, string>;
  disabled: Set<string>;
  approval: boolean;
  ttl: number;
  separate: boolean;
};
export function createVirtualMcp(
  org: Organization,
  gateway: Gateway,
  log: (event: string, actor: string) => Promise<void>,
  now: () => number,
  sealRegistry: (
    purpose?: "registry" | "middleware",
  ) => Promise<{ iv: Uint8Array; ciphertext: ArrayBuffer }>,
) {
  const governance = createGovernance(org, now, log, () =>
    sealRegistry("middleware"),
  );
  const bundles = new Map<string, Bundle>(),
    manifest = createManifestRegistry(),
    approvals = createApprovals(org.id, now, log),
    oauth = new Map<string, ReturnType<typeof createBundleOAuth>>();
  const version = (actor: string) =>
    org.members.find((m) => m.id === actor && m.status === "active")?.version;
  const hosted = createHostedRuntime(
    now,
    (id) => gateway.snapshot().networks.some((n) => n.id === id),
    version,
    sealRegistry,
  );
  const handlers = new Map<string, (tool: string, args: Json) => Json>();
  const scopes = new Map<string, () => string[]>();
  const agentScope = new Map<string, Set<string>>();
  function allowed(slug: string, name: string, principal: string) {
    if (agentScope.has(principal) && !agentScope.get(principal)!.has(name))
      return false;
    return scopes.get(slug)?.().includes(name) ?? true;
  }
  function get(slug: string) {
    const b = bundles.get(slug);
    if (!b) throw Error("Unknown virtual MCP.");
    return b;
  }
  function manage(actor: string, permission: string) {
    const grants = effective(org, actor);
    if (!grants.has("*") && !grants.has(permission))
      throw Error("Management permission required.");
  }
  function permit(b: Bundle, actor: string, edit = false) {
    const level = access(org, b.resource, actor);
    if (level === "denied" || (edit && level !== "can_edit"))
      throw Error("Bundle access denied.");
  }
  function inventory(b: Bundle) {
    return [...b.attachments].flatMap(([connector, alias]) =>
      (manifest.versions(connector).at(-1)?.tools ?? []).map((t) => ({
        ...t,
        connector,
        tool: t.name,
        name: alias + "__" + t.name,
        overLimit: (alias + "__" + t.name).length > 64,
        enabled:
          manifest.allowed(connector, t.name) &&
          !b.disabled.has(alias + "__" + t.name),
      })),
    );
  }
  function tool(
    slug: string,
    actor: string,
    name: string,
    workload?: () => void,
  ) {
    const b = get(slug);
    if (workload) workload();
    else permit(b, actor);
    if (org.features.gateway_kill_switch_active)
      throw Error("Organization gateway paused.");
    const t = inventory(b).find((t) => t.name === name && t.enabled);
    if (!t || !allowed(slug, name, actor)) throw Error("Tool unavailable.");
    return { b, t };
  }
  function readiness(id: string, actor: string, workload = false) {
    const r = hosted.readiness(id, actor);
    return {
      healthy:
        r.healthy &&
        (gateway.snapshot().connectors.find((c) => c.id === id)?.kind !==
          "Hosted" ||
          hosted.has(id)),
      missing: r.missing,
      connected: gateway.connected(id, actor, workload),
    };
  }
  return {
    governance,
    attachAgent(
      actor: string,
      id: string,
      name: string,
      slug: string,
      tools: string[],
    ) {
      manage(actor, "org:agents:manage");
      permit(get(slug), actor, true);
      governance.agents.addScoped(id, name, slug);
      agentScope.set(id, new Set(tools));
    },
    registerLocal(id: string, handler: (tool: string, args: Json) => Json) {
      handlers.set(id, handler);
    },
    connectorIds: () => gateway.snapshot().connectors.map((c) => c.id),
    createAgent(actor: string, name: string, scope?: () => string[]) {
      manage(actor, "org:agents:manage");
      const slug = "workload-" + crypto.randomUUID().slice(0, 12);
      this.create(slug, name, "Dedicated demo workload gateway", actor);
      const id = "agent:" + slug;
      governance.agents.add(id, name, slug);
      if (scope) scopes.set(slug, scope);
      return { id, slug };
    },
    hosted,
    manifest,
    approvals,
    create(slug: string, display: string, description: string, actor: string) {
      manage(actor, "org:vmcp:manage");
      if (
        !/^[a-z][a-z0-9-]{0,47}$/.test(slug) ||
        bundles.has(slug) ||
        !display.trim()
      )
        throw Error("Use a unique lowercase slug and a display name.");
      const resource =
        org.resources.push({ name: display, entire: false, grants: [] }) - 1;
      bundles.set(slug, {
        slug,
        display,
        description,
        instructions: "",
        resource,
        attachments: new Map(),
        disabled: new Set(),
        approval: false,
        ttl: 3600,
        separate: false,
      });
      oauth.set(
        slug,
        createBundleOAuth(slug, now, (actor) =>
          access(org, resource, actor) === "denied"
            ? undefined
            : version(actor),
        ),
      );
    },
    configure(
      slug: string,
      actor: string,
      values: {
        display: string;
        description: string;
        instructions: string;
        entire: boolean;
        approval: boolean;
        ttl: number;
        separate: boolean;
      },
    ) {
      const b = get(slug);
      permit(b, actor, true);
      if (
        !values.display.trim() ||
        !Number.isInteger(values.ttl) ||
        values.ttl < 30 ||
        values.ttl > 86400
      )
        throw Error("Enter a name and a lifetime of 30 to 86400 seconds.");
      Object.assign(b, values);
      Object.assign(org.resources[b.resource], {
        name: values.display,
        entire: values.entire,
      });
    },
    attach(slug: string, id: string, alias: string, actor: string) {
      const b = get(slug);
      permit(b, actor, true);
      if (
        !gateway.snapshot().connectors.some((c) => c.id === id) ||
        !/^[-a-z0-9]{1,48}$/.test(alias) ||
        [...b.attachments].some(([other, a]) => other !== id && a === alias)
      )
        throw Error("Choose an installed connector and unique alias.");
      if (b.attachments.has(id) && b.attachments.get(id) !== alias)
        throw Error("Detach before changing the alias.");
      b.attachments.set(id, alias);
    },
    detach(slug: string, id: string, actor: string) {
      const b = get(slug);
      permit(b, actor, true);
      b.attachments.delete(id);
    },
    store(actor: string) {
      return [...bundles.values()]
        .filter((b) => access(org, b.resource, actor) !== "denied")
        .map((b) => ({
          slug: b.slug,
          display: b.display,
          description: b.description,
          instructions: b.instructions,
          entire: org.resources[b.resource].entire,
          approval: b.approval,
          ttl: b.ttl,
          separate: b.separate,
          connectors: [...b.attachments].map(([id, alias]) => ({
            id,
            alias,
            ...readiness(id, actor),
          })),
        }));
    },
    publish(id: string, value: Manifest, actor: string) {
      manage(actor, "org:connectors:manage");
      if (!gateway.snapshot().connectors.some((c) => c.id === id))
        throw Error("Unknown connector.");
      manifest.publish(id, value, org.features.require_manual_tool_approval);
    },
    curate(
      slug: string,
      name: string,
      on: boolean,
      actor: string,
      scope: "bundle" | "connector",
    ) {
      const b = get(slug);
      permit(b, actor, true);
      const t = inventory(b).find((t) => t.name === name);
      if (!t) throw Error("Unknown tool.");
      if (scope === "connector") {
        manage(actor, "org:connectors:manage");
        manifest.set(t.connector, t.tool, on);
      } else if (on) b.disabled.delete(name);
      else b.disabled.add(name);
    },
    inventory(slug: string, actor: string) {
      const b = get(slug);
      permit(b, actor, true);
      return inventory(b);
    },
    async listForCaller(
      slug: string,
      actor: string,
      client: string,
      handle: string,
    ) {
      if (!handle) return this.list(slug, actor, client);
      const caller = await governance.agents.resolve(handle, slug);
      actor = caller.id;
      return inventory(get(slug))
        .filter((t) => t.enabled && allowed(slug, t.name, actor))
        .map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        }));
    },
    list(slug: string, actor: string, client: string) {
      const b = get(slug);
      permit(b, actor);
      return inventory(b)
        .filter((t) => t.enabled && allowed(slug, t.name, actor))
        .map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema:
            client === "Microsoft 365 Copilot"
              ? { additionalProperties: false, ...t.inputSchema }
              : t.inputSchema,
          warning:
            client.startsWith("Claude") && t.overLimit
              ? "Exceeds 64 characters"
              : "",
        }));
    },
    request(slug: string, actor: string, name: string, args: Json) {
      const { b, t } = tool(slug, actor, name);
      return approvals.request(slug, t.connector, t.tool, args, actor, b.ttl);
    },
    async decide(id: string, actor: string, approve: boolean) {
      const r = approvals.list().find((r) => r.id === id);
      if (!r) throw Error("Unknown approval.");
      const b = get(r.bundle);
      permit(b, actor, true);
      await approvals.decide(id, actor, approve, b.separate);
    },
    async call(
      slug: string,
      actor: string,
      name: string,
      args: Json,
      approval = "",
      handle = "",
      session = "",
      contextualCheck?: () => void,
      trace?: string[],
    ) {
      const principal = handle
        ? await governance.agents.resolve(handle, slug)
        : null;
      if (principal) actor = principal.id;
      const workload = principal
        ? () => governance.agents.check(principal.id, principal.epoch, slug)
        : undefined;
      contextualCheck?.();
      const { b, t } = tool(slug, actor, name, workload);
      const ctx = {
        actor,
        bundle: slug,
        connector: t.connector,
        tool: name,
        clientIp: "192.0.2.1",
      };
      trace?.push(
        org.features.rate_limits_enabled
          ? "Rate limiter"
          : "Rate limiter · disabled",
      );
      if (org.features.rate_limits_enabled) {
        const observations = governance.limits.take(
          slug,
          actor,
          t.connector,
          name,
        );
        for (const id of observations)
          await log("Rate limit monitored " + id, actor);
      }
      const screened = await governance.phase(ctx, "Request", args, trace);
      const ready = readiness(t.connector, actor, !!workload);
      if (!ready.healthy)
        throw Error("Hosted connector has no healthy revision.");
      if (!ready.connected || ready.missing.length)
        return {
          error: {
            code: "connection_required",
            connector: t.connector,
            environment: ready.missing,
            link: "#connect=" + t.connector,
          },
        };
      trace?.push(b.approval ? "Approval required" : "Approval · not required");
      if (b.approval)
        await approvals.consume(
          approval,
          slug,
          t.connector,
          t.tool,
          args,
          actor,
        );
      const receipt = await gateway.invoke(
        t.connector,
        actor,
        () => {
          contextualCheck?.();
          tool(slug, actor, name, workload);
        },
        hosted.readiness(t.connector, actor).network,
        !!workload,
        { vmcp: slug, tool: name, session },
      );
      if (hosted.has(t.connector))
        await verifyHostedReceipt(
          receipt.token,
          (await gateway.jwks()).keys,
          org.id,
          t.connector,
          actor,
          now(),
        );
      const local = handlers.get(t.connector);
      trace?.push(local ? "Local connector" : "Simulated connector");
      const sampleResult = await governance.phase(
        ctx,
        "Response",
        local
          ? local(t.tool, screened)
          : {
              message: "Sample connector result",
              argumentsReceived: screened,
            },
        trace,
      );
      workload?.();
      return {
        result: {
          sampleResult,
          argumentsMasked: screened !== args,
          name,
          revision: hosted.has(t.connector)
            ? hosted.inspect(t.connector).live
            : undefined,
          route: receipt.route,
          tokenLifetime: receipt.claims.exp - receipt.claims.iat,
        },
      };
    },
    async requestAgent(handle: string, slug: string, name: string, args: Json) {
      const p = await governance.agents.resolve(handle, slug);
      const { b, t } = tool(slug, p.id, name, () =>
        governance.agents.check(p.id, p.epoch, slug),
      );
      return approvals.request(slug, t.connector, t.tool, args, p.id, b.ttl);
    },
    oauth(slug: string) {
      get(slug);
      return oauth.get(slug)!;
    },
    setLock(slug: string, id: string, actor: string) {
      permit(get(slug), actor, true);
      oauth.get(slug)!.setLock(id);
    },
    kill(actor: string, on: boolean) {
      manage(actor, "org:settings:manage");
      org.features.gateway_kill_switch_active = on;
    },
  };
}
