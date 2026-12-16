import { z } from "zod";
import { load, JSON_SCHEMA } from "js-yaml";
import { canonical } from "@/lib/security/signed-record";
import {
  kind,
  scopes,
  permission,
  manifest,
  resource,
  type Resource,
} from "@/types/admin-demo";
import type { Organization } from "@/lib/demo-data/organizations";
import type { createAuditDemo } from "./audit-demo";
import { effective } from "./enterprise-demo";
type Key = {
  id: string;
  owner: string;
  version: number;
  permissions: string[];
  value: string;
};
function fail(status: number, message: string): never {
  throw Object.assign(Error(message), { status });
}
const index = (r: Resource) => r.kind + "/" + r.id;
export function createAdminAPI(
  org: Organization,
  audit: ReturnType<typeof createAuditDemo>,
) {
  const keys = new Map<string, Key>(),
    state = new Map<string, Resource>();
  const value = () => "patch_adm_demo_" + crypto.randomUUID();
  function issue(actor: string, input: string[]) {
    const permissions = z.array(permission).min(1).parse(input),
      rights = effective(org, actor),
      member = org.members.find((m) => m.id === actor && m.status === "active");
    if (!member || permissions.some((p) => !rights.has("*") && !rights.has(p)))
      fail(403, "Scope denied.");
    const key = {
      id: crypto.randomUUID(),
      owner: actor,
      version: member.version,
      permissions,
      value: value(),
    };
    keys.set(key.id, key);
    return structuredClone(key);
  }
  function authenticate(token: string) {
    const k = [...keys.values()].find((k) => k.value === token);
    if (
      !k ||
      !org.members.some(
        (m) =>
          m.status === "active" && m.id === k.owner && m.version === k.version,
      )
    )
      fail(401, "Invalid demo key.");
    const rights = effective(org, k.owner);
    if (k.permissions.some((p) => !rights.has("*") && !rights.has(p)))
      fail(403, "Permission removed.");
    return k;
  }
  function check(k: Key, p: string) {
    if (!k.permissions.includes(p)) fail(403, "Missing key permission.");
  }
  function reconcile(k: Key, text: string, apply: boolean) {
    if (text.length > 65536 || /(?:^|\s)[&*][\w-]/m.test(text))
      fail(400, "Use a small alias-free manifest.");
    const doc = manifest.parse(load(text, { schema: JSON_SCHEMA })),
      desired = new Map(doc.resources.map((r) => [index(r), r]));
    if (desired.size !== doc.resources.length) fail(400, "Duplicate resource.");
    const diff: { action: "create" | "update" | "delete"; path: string }[] = [];
    for (const [path, r] of desired) {
      check(k, scopes[r.kind]);
      const old = state.get(path);
      if (!old || canonical(old.spec) !== canonical(r.spec))
        diff.push({ action: old ? "update" : "create", path });
    }
    if (doc.prune)
      for (const [path, r] of state)
        if (!desired.has(path)) {
          check(k, scopes[r.kind]);
          diff.push({ action: "delete", path });
        }
    if (apply)
      for (const d of diff) {
        if (d.action === "delete") state.delete(d.path);
        else state.set(d.path, desired.get(d.path)!);
      }
    return diff;
  }
  function request(
    token: string,
    method: string,
    path: string,
    body?: unknown,
  ): unknown {
    const key = authenticate(token);
    const match =
      /^\/v1\/admin\/([a-z-]+)(?:\/([\w.-]+))?(?:\/(rotate))?$/.exec(path);
    if (!match) fail(404, "Unknown route.");
    const [, group, id, operation] = match;
    if (operation && group !== "keys") fail(404, "Unknown route.");
    if (group === "keys") {
      if (!id && method === "GET")
        return [...keys.values()]
          .filter(
            (k) =>
              k.owner === key.owner &&
              k.permissions.every((p) => key.permissions.includes(p)),
          )
          .map(({ id, permissions }) => ({ id, permissions }));
      if (!id && method === "POST") {
        const { permissions } = z
          .strictObject({ permissions: z.array(permission) })
          .parse(body);
        permissions.forEach((p) => check(key, p));
        return issue(key.owner, permissions);
      }
      const target = keys.get(id);
      if (!target || target.owner !== key.owner) fail(404, "Unknown key.");
      target.permissions.forEach((p) => check(key, p));
      if (operation && method === "POST") {
        target.value = value();
        return structuredClone(target);
      }
      if (!operation && method === "DELETE") return keys.delete(id);
    }
    if (group === "usage" && !id && method === "GET") {
      check(key, "org:audit:view_all");
      const rows = audit.read(key.owner);
      return {
        mcpCalls: rows.filter((r) => r.event === "MCP tool call").length,
        llmMicrocents: rows
          .filter((r) => r.event === "llm.inference")
          .reduce((s, r) => s + Number(r.metadata?.cost ?? 0), 0),
        monitorEvents: rows.filter((r) => r.event === "agent_monitor.hook")
          .length,
      };
    }
    if (
      group === "gitops" &&
      method === "POST" &&
      (id === "plan" || id === "apply")
    )
      return reconcile(
        key,
        typeof body === "string" ? body : JSON.stringify(body),
        id === "apply",
      );
    const result = kind.safeParse(group);
    if (!result.success) fail(404, "Unknown route.");
    check(key, scopes[result.data]);
    const ref = group + "/" + id,
      old = state.get(ref);
    if (method === "GET" && !id)
      return structuredClone(
        [...state.values()].filter((r) => r.kind === group),
      );
    if (id && !old) fail(404, "Unknown resource.");
    if (method === "GET") return structuredClone(old);
    if (method === "DELETE" && id) return state.delete(ref);
    if (
      (method === "POST" && !id) ||
      (id && (method === "PUT" || method === "PATCH"))
    ) {
      const input = id
        ? {
            id,
            spec:
              method === "PATCH"
                ? {
                    ...old?.spec,
                    ...z.record(z.string(), z.unknown()).parse(body),
                  }
                : body,
          }
        : z.strictObject({ id: z.string(), spec: z.unknown() }).parse(body);
      const r = resource.parse({ kind: group, ...input });
      if (!id && state.has(index(r))) fail(409, "Already exists.");
      state.set(index(r), r);
      return structuredClone(r);
    }
    fail(405, "Unsupported operation.");
  }
  return { issue, request };
}
