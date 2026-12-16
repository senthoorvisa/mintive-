import { z } from "zod";
import type { Organization } from "@/lib/demo-data/organizations";
import { effective } from "./enterprise-demo";
import { createFixtureIssuer } from "@/lib/security/fixture-assertions";
import type { createVirtualMcp } from "./virtual-mcp";
const shared = z
  .object({
    tenant: z.uuid(),
    channel: z.string().min(1),
    team: z.string().min(1),
    directConnect: z.literal(true),
  })
  .strict();
const identity = z
  .object({ oid: z.uuid(), upn: z.email().toLowerCase() })
  .strict();
export function createTeams(
  org: Organization,
  v: ReturnType<typeof createVirtualMcp>,
  now: () => number,
) {
  const metadata = {
      issuer: "https://api.botframework.com",
      discovery:
        "https://login.botframework.com/v1/.well-known/openidconfiguration",
      audience: "demo:" + org.id,
    },
    issuer = createFixtureIssuer();
  let config: z.infer<typeof shared> | undefined;
  const users = new Map<
      string,
      { upn: string; member: string; version: number }
    >(),
    cards = new Map<string, string>();
  function admin(actor: string) {
    if (!effective(org, actor).has("*")) throw Error("Admin required.");
  }
  function channel() {
    if (!config) throw Error("Shared channel not ready.");
    return config;
  }
  return {
    configured: () => !!config,
    configure(actor: string, input: unknown) {
      admin(actor);
      if (!org.plan.startsWith("Enterprise")) throw Error("Enterprise only.");
      config = shared.parse(input);
      users.clear();
      cards.clear();
    },
    verifyMember(actor: string, member: string, input: unknown) {
      admin(actor);
      channel();
      const { oid, upn } = identity.parse(input),
        m = org.members.find((m) => m.id === member && m.status === "active");
      if (!m || [...users.values()].some((u) => u.upn === upn))
        throw Error("Choose a verified member.");
      users.set(oid, { upn, member, version: m.version });
    },
    feed() {
      const destination = channel();
      const alerts = [
        ...v.manifest.alerts().map((a) => ({
          type: "Manifest drift",
          connector: a.connector,
          version: a.version,
        })),
        ...v.governance.guard
          .view()
          .records.filter(
            (f) => f.confidence_band === "high" && f.status === "open",
          )
          .map((f) => ({ type: "High severity", id: f.id })),
      ];
      const approvals = v.approvals
        .list()
        .filter((r) => r.status === "created" && r.expires > now())
        .map((r) => {
          const id = cards.get(r.id) ?? crypto.randomUUID();
          cards.set(r.id, id);
          return {
            type: "AdaptiveCard",
            version: "1.5",
            body: [
              {
                type: "TextBlock",
                text: r.actor + " requests " + r.tool + " on " + r.bundle,
              },
            ],
            actions: ["Approve", "Deny"].map((title) => ({
              type: "Action.Submit",
              title,
              data: { id, decision: title },
            })),
          };
        });
      return structuredClone({ destination, alerts, approvals });
    },
    async fixture(input: unknown) {
      const user = identity.parse(input);
      return (
        "Bearer " +
        (await issuer.sign(metadata.issuer, {
          ...channel(),
          ...user,
          aud: metadata.audience,
          exp: Math.floor(now() / 1000) + 300,
        }))
      );
    },
    async click(auth: string, input: unknown) {
      if (!auth.startsWith("Bearer ")) throw Error("Missing bearer.");
      const claims = await issuer.verify(metadata.issuer, auth.slice(7)),
        dest = channel(),
        u = users.get(claims.oid);
      if (
        claims.aud !== metadata.audience ||
        claims.exp <= now() / 1000 ||
        claims.tenant !== dest.tenant ||
        claims.channel !== dest.channel ||
        claims.team !== dest.team ||
        !u ||
        u.upn !== claims.upn ||
        !org.members.some(
          (m) =>
            m.id === u.member &&
            m.version === u.version &&
            m.status === "active",
        )
      )
        throw Error("Unverified Teams actor.");
      const { id, decision } = z
        .object({ id: z.uuid(), decision: z.enum(["Approve", "Deny"]) })
        .strict()
        .parse(input);
      const request = [...cards].find(([, value]) => value === id)?.[0];
      if (!request) throw Error("Invalid card.");
      await v.decide(request, u.member, decision === "Approve");
      cards.delete(request);
    },
  };
}
