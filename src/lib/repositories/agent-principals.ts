import { createFixtureIssuer } from "@/lib/security/fixture-assertions";
import { base64, utf8 } from "@/lib/security/signed-record";
export const issuers = [
  "AWS IAM",
  "GCP Workload Identity",
  "GitHub Actions",
  "Kubernetes",
] as const;
type Trust = {
  issuer: (typeof issuers)[number];
  audience: string;
  claims: Record<string, string>;
};
type Identity = {
  id: string;
  name: string;
  bundle: string;
  active: boolean;
  epoch: number;
  trust?: Trust;
};
type Ticket = {
  id: string;
  epoch: number;
  until: number;
  kind: "Bearer" | "M2M client" | "Access" | "WIF";
};
const hash = async (s: string) =>
  base64(await crypto.subtle.digest("SHA-256", utf8(s)));
export function createPrincipals(now: () => number) {
  const issuer = createFixtureIssuer();
  const identities = new Map<string, Identity>(),
    tickets = new Map<string, Ticket>();
  function get(id: string) {
    const a = identities.get(id);
    if (!a) throw Error("Unknown workload.");
    return a;
  }
  async function issue(id: string, kind: Ticket["kind"], seconds?: number) {
    const a = get(id);
    if (
      !a.active ||
      (seconds !== undefined && (!Number.isSafeInteger(seconds) || seconds < 1))
    )
      throw Error("Invalid demo grant.");
    const epoch = a.epoch;
    const iat = Math.floor(now() / 1000);
    const value =
      kind === "Access"
        ? await issuer.sign("demo:agent-gateway", {
            sub: id,
            act_type: "agent",
            vmcp_id: a.bundle,
            iat,
            exp: iat + 1800,
            jti: crypto.randomUUID(),
          })
        : "demo_" + crypto.randomUUID();
    const ticket = {
      id,
      epoch,
      kind,
      until: seconds === undefined ? Infinity : now() + seconds * 1000,
    };
    tickets.set(await hash(value), ticket);
    return value;
  }
  async function validate(value: string, kinds: Ticket["kind"][]) {
    const t = tickets.get(await hash(value));
    if (!t || !kinds.includes(t.kind) || t.until <= now())
      throw Error("Demo grant rejected.");
    const a = get(t.id);
    if (!a.active || a.epoch !== t.epoch) throw Error("Demo grant revoked.");
    return a;
  }
  return {
    addScoped(id: string, name: string, bundle: string) {
      if (identities.has(id) || !name.trim())
        throw Error("Choose a unique workload.");
      identities.set(id, { id, name, bundle, active: true, epoch: 1 });
    },
    add(id: string, name: string, bundle: string) {
      if (
        identities.has(id) ||
        !name.trim() ||
        [...identities.values()].some((a) => a.bundle === bundle)
      )
        throw Error("Choose a unique workload.");
      identities.set(id, { id, name, bundle, active: true, epoch: 1 });
    },
    list: () => structuredClone([...identities.values()]),
    state: (id: string) => structuredClone(identities.get(id)),
    setActive(id: string, on: boolean) {
      const a = get(id);
      a.epoch++;
      a.active = on;
    },
    revoke(id: string) {
      get(id).epoch++;
    },
    issueBearer: (id: string, seconds?: number) => issue(id, "Bearer", seconds),
    issueClient: (id: string) => issue(id, "M2M client"),
    async exchange(id: string, secret: string) {
      const a = await validate(secret, ["M2M client"]);
      if (a.id !== id) throw Error("Client mismatch.");
      return issue(id, "Access", 1800);
    },
    trust(id: string, config: Trust) {
      if (
        !issuers.includes(config.issuer) ||
        !config.audience.trim() ||
        !Object.keys(config.claims).length
      )
        throw Error("Specify issuer, audience and required claims.");
      get(id).trust = structuredClone(config);
      get(id).epoch++;
    },
    async assertion(f: Trust) {
      return issuer.sign("demo:" + f.issuer, {
        aud: f.audience,
        claims: f.claims,
        exp: Math.floor(now() / 1000) + 120,
      });
    },
    async federate(id: string, token: string) {
      const t = get(id).trust;
      if (!t) throw Error("Configure fixture trust.");
      const f = await issuer.verify("demo:" + t.issuer, token);
      if (
        f.aud !== t.audience ||
        !Number.isInteger(f.exp) ||
        f.exp <= Math.floor(now() / 1000) ||
        !f.claims ||
        !Object.entries(t.claims).every(
          ([k, v]) => Object.hasOwn(f.claims, k) && f.claims[k] === v,
        )
      )
        throw Error("Workload fixture does not match trust policy.");
      return issue(id, "WIF", 1800);
    },
    async resolve(handle: string, bundle: string) {
      const a = await validate(handle, ["Access", "WIF", "Bearer"]);
      if (a.bundle !== bundle) throw Error("Workload scope mismatch.");
      return { id: a.id, epoch: a.epoch };
    },
    check(id: string, epoch: number, bundle: string) {
      const a = get(id);
      if (!a.active || a.epoch !== epoch || a.bundle !== bundle)
        throw Error("Workload authorization revoked.");
    },
  };
}
