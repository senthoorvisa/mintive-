import {
  seedOrganization,
  permissions,
  type Grant,
  type Organization,
  type Status,
} from "@/lib/demo-data/organizations";

export function effective(org: Organization, id: string) {
  const member = org.members.find((m) => m.id === id && m.status === "active");
  if (!member) return new Set<string>();
  const roles = [
    member.role,
    ...org.groups.filter((g) => g.members.includes(id)).map((g) => g.role),
  ];
  return new Set(roles.flatMap((role) => org.roles[role] ?? []));
}
export function access(org: Organization, resource: number, id: string) {
  const r = org.resources[resource];
  if (!r || !org.members.some((m) => m.id === id && m.status === "active"))
    return "denied";
  if (effective(org, id).has("*")) return "can_edit";
  const applicable = r.grants.filter((g) =>
    g.type === "user"
      ? g.id === id
      : org.groups.some(
          (group) => group.id === g.id && group.members.includes(id),
        ),
  );
  if (applicable.some((g) => g.level === "can_edit")) return "can_edit";
  return r.entire || applicable.length ? "can_use" : "denied";
}
export function updateMember(
  org: Organization,
  id: string,
  status: Status,
  role?: string,
) {
  const m = org.members.find((m) => m.id === id);
  if (!m || (role && !Object.hasOwn(org.roles, role)))
    throw Error("Unknown member or role.");
  if (
    m.status === "active" &&
    m.role === "Admin" &&
    (status !== "active" || (role && role !== "Admin")) &&
    !org.members.some(
      (x) => x !== m && x.status === "active" && x.role === "Admin",
    )
  )
    throw Error("The organization needs an active direct Admin.");
  if (status !== "active" && m.status === "active") {
    m.version++;
    m.artifacts = { sessions: 0, tokens: 0, credentials: 0 };
  }
  m.status = status;
  if (role) m.role = role;
}
export function createRole(
  org: Organization,
  actor: string,
  name: string,
  keys: string[],
) {
  const allowed = effective(org, actor);
  if (
    !allowed.has("*") &&
    (!allowed.has("org:roles:manage") || keys.some((k) => !allowed.has(k)))
  )
    throw Error("Permission escalation denied.");
  if (
    !/^[A-Za-z][\w -]{0,31}$/.test(name) ||
    name in org.roles ||
    keys.some((k) => !permissions.some((p) => p === k))
  )
    throw Error("Choose a new role name and valid permissions.");
  org.roles[name] = [...new Set(keys)];
}
export function applyGrants(
  org: Organization,
  index: number,
  subjects: Pick<Grant, "id" | "type">[],
  level: Grant["level"] | "revoke",
) {
  const r = org.resources[index];
  if (
    subjects.some(
      (s) =>
        !(s.type === "user" ? org.members : org.groups).some(
          (x) => x.id === s.id,
        ),
    )
  )
    throw Error("Unknown subject for this tenant.");
  r.grants = r.grants.filter(
    (g) => !subjects.some((s) => s.type === g.type && s.id === g.id),
  );
  if (level !== "revoke")
    r.grants.push(...subjects.map((s) => ({ ...s, level })));
}
export function demoTenants() {
  return [seedOrganization("Atlas", "US"), seedOrganization("Boreal", "EU")];
}
export function registerDomain(org: Organization, input: string) {
  const name = input.trim().toLowerCase();
  if (
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+test$/.test(name) ||
    name.length > 253
  )
    throw Error("Use a fictional domain ending in .test.");
  if (org.domains.some((d) => d.name === name))
    throw Error("Domain is already registered here.");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  org.domains.push({
    name,
    verified: false,
    challenge:
      "patch-verify=" +
      Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join(""),
  });
}
export function verifyDomain(
  org: Organization,
  all: Organization[],
  name: string,
  txt: string,
) {
  const domain = org.domains.find((d) => d.name === name);
  if (!domain || domain.challenge !== txt)
    throw Error("The simulated TXT record does not match.");
  if (
    all.some(
      (o) =>
        o.id !== org.id && o.domains.some((d) => d.name === name && d.verified),
    )
  )
    throw Error("409 · Domain already verified by another organization.");
  domain.verified = true;
}
export function discover(
  org: Organization,
  all: Organization[],
  email: string,
) {
  if (!/^[^@\s]+@[^@\s]+\.test$/i.test(email))
    throw Error("Use a fictional email address ending in .test.");
  const domain = email.toLowerCase().split("@")[1];
  const owner = all.find((o) =>
    o.domains.some((d) => d.verified && d.name === domain),
  );
  if (owner && owner.id !== org.id)
    throw Error("Cross-organization account creation blocked.");
  if (owner) return org.provider + " · " + org.protocol;
  if (org.enforce)
    throw Error("Enterprise sign-in requires a verified domain.");
  return "Google or GitHub · social fallback";
}

export function activityPreview(org:Organization,id:string){
 const member=org.members.find(m=>m.id===id&&m.status==="active");
 if(!member)return [];
 const keys=effective(org,id);
 return org.members.filter(m=>m.status==="active"&&(m.id===id||keys.has("*")||keys.has("org:audit:view_all")||keys.has("org:audit:view_content"))).map(m=>({
   actor:m.name,action:"Sample workspace visit",detail:m.id===id||keys.has("*")||keys.has("org:audit:view_content")?"Viewed the synthetic catalog":null,
 }));
}
