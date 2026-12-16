import type { Organization } from "@/lib/demo-data/organizations";
import { updateMember } from "./enterprise-demo";

type Entry = {
  id: string;
  externalId: string;
  userName?: string;
  displayName: string;
  active?: boolean;
  members?: { value: string }[];
};
type Body = {
  id?: string;
  externalId?: string;
  userName?: string;
  displayName?: string;
  active?: boolean;
  members?: { value: string }[];
  Operations?: { op: string; path?: string; value?: unknown }[];
};
function failure(status: number, detail: string) {
  return {
    status,
    body: {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"],
      status: String(status),
      detail,
    },
  };
}
async function digest(value: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ).join(",");
}
export function createDemoScim() {
  const tokens = new Map<string, string>();
  return {
    async rotate(org: Organization) {
      const token = "simulation-" + crypto.randomUUID();
      tokens.set(org.id, await digest(token));
      return token;
    },
    async request(
      org: Organization,
      token: string,
      method: "GET" | "POST" | "PATCH" | "DELETE",
      path: string,
      body: Body = {},
      filter = "",
    ) {
      if (tokens.get(org.id) !== (await digest(token)))
        return failure(401, "Demo directory token rejected");
      if (path === "/scim/v2/ServiceProviderConfig" && method === "GET")
        return {
          status: 200,
          body: {
            patch: { supported: true },
            filter: { supported: true, maxResults: 100 },
          },
        };
      const match = /^\/scim\/v2\/(Users|Groups)(?:\/([\w.-]+))?$/.exec(path);
      if (!match) return failure(404, "Unknown SCIM path");
      const users = match[1] === "Users",
        id = match[2];
      const entries: Entry[] = users
        ? org.members
            .filter((m) => m.status !== "deprovisioned")
            .map((m) => ({
              id: m.id,
              userName: m.name,
              displayName: m.name,
              externalId: m.id,
              active: m.status === "active",
            }))
        : org.groups.map((g) => ({
            id: g.id,
            displayName: g.id,
            externalId: g.id,
            members: g.members.map((value) => ({ value })),
          }));
      const entry = entries.find((e) => e.id === id);
      if (id && !entry) return failure(404, "Resource missing");
      if (method === "GET") {
        if (id) return { status: 200, body: entry };
        const criterion =
          /^(userName|externalId|displayName) eq "([^"]+)"$/.exec(filter);
        if (filter && !criterion) return failure(400, "Unsupported filter");
        const resources = entries.filter(
          (e) => !criterion || e[criterion[1] as keyof Entry] === criterion[2],
        );
        return {
          status: 200,
          body: { totalResults: resources.length, Resources: resources },
        };
      }
      try {
        if (method === "POST" && !id) {
          const key =
            body.externalId ?? (users ? body.userName : body.displayName);
          if (!key || !/^[-\w.]{1,60}$/.test(key))
            return failure(400, "Invalid synthetic identifier");
          if ((users ? org.members : org.groups).some((x) => x.id === key))
            return failure(409, "Duplicate identifier");
          if (users)
            org.members.push({
              id: key,
              name: body.userName ?? key,
              status: body.active === false ? "suspended" : "active",
              role: "Member",
              version: 1,
              artifacts: { sessions: 0, tokens: 0, credentials: 0 },
            });
          else {
            const members = (body.members ?? []).map((m) => m.value);
            if (!members.every((m) => org.members.some((x) => x.id === m)))
              return failure(400, "Unknown member");
            org.groups.push({ id: key, members, role: "Member" });
          }
          return { status: 201, body: { id: key } };
        }
        if (method === "DELETE" && id) {
          if (users) {
            updateMember(org, id, "deprovisioned");
            for (const g of org.groups)
              g.members = g.members.filter((m) => m !== id);
          } else {
            org.groups = org.groups.filter((g) => g.id !== id);
            for (const r of org.resources)
              r.grants = r.grants.filter(
                (g) => g.type !== "directory_group" || g.id !== id,
              );
          }
          return { status: 204, body: null };
        }
        if (method === "PATCH" && id && body.Operations?.length) {
          const next = structuredClone(org);
          for (const op of body.Operations) {
            const kind = op.op.toLowerCase();
            if (!["add", "remove", "replace"].includes(kind))
              return failure(400, "Unknown operation");
            if (
              users &&
              op.path === "active" &&
              (typeof op.value === "boolean" || kind === "remove")
            )
              updateMember(
                next,
                id,
                op.value === true && kind !== "remove" ? "active" : "suspended",
              );
            else if (!users && op.path === "members") {
              const group = next.groups.find((g) => g.id === id)!;
              const members =
                op.value === undefined && kind === "remove"
                  ? group.members
                  : op.value;
              if (!Array.isArray(members))
                return failure(400, "Invalid group membership");
              const values = members.map((m) =>
                typeof m === "string" ? m : m?.value,
              );
              if (
                !values.every(
                  (v) =>
                    typeof v === "string" &&
                    next.members.some((m) => m.id === v),
                )
              )
                return failure(400, "Unknown member");
              group.members =
                kind === "remove"
                  ? group.members.filter((v) => !values.includes(v))
                  : [
                      ...new Set([
                        ...(kind === "add" ? group.members : []),
                        ...values,
                      ]),
                    ];
            } else return failure(400, "Unsupported fixture attribute");
          }
          Object.assign(org, next);
          return { status: 200, body: { id } };
        }
        return failure(400, "Unsupported request");
      } catch (e) {
        return failure(409, e instanceof Error ? e.message : "Conflict");
      }
    },
  };
}
