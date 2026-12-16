import type { Organization } from "@/lib/demo-data/organizations";
import { access, effective } from "./enterprise-demo";
import { base64, utf8 } from "@/lib/security/signed-record";
export const vendors = [
  "AWS Secrets Manager",
  "Google Cloud Secret Manager",
  "Azure Key Vault",
] as const;
export const modes = [
  "Managed OAuth",
  "Custom OAuth",
  "Service account OAuth",
  "Shared API key",
  "Personal API key",
  "Personal environment",
  "External provider",
  "Identity forwarding",
] as const;
export const catalog = [
  "Salesforce",
  "Freshservice",
  "incident.io",
  "Dynamics 365 Business Central",
  "Google Workspace",
  "Google Ads",
  "Snowflake",
  "Elasticsearch",
] as const;
type Mode = (typeof modes)[number];
type Provider = {
  id: string;
  vendor: (typeof vendors)[number];
  trust: string;
  resolutions: number;
};
type Network = {
  id: string;
  name: string;
  hosts: string[];
  cidrs: string[];
  enrollment: number;
  heartbeat: number | null;
};
export type Connector = {
  id: string;
  name: string;
  url: string;
  mode: Mode;
  prefix: string;
  provider: string;
  network: string;
  attached: boolean;
  connectMs: number;
  requestMs: number;
  kind: "Remote" | "Hosted";
  oauth?: {
    clientId: string;
    authorizationUrl: string;
    tokenUrl: string;
    scopes: string[];
    callback: string;
  };
};
function endpoint(raw: string, privateRoute: boolean) {
  if (/[<>{}]/.test(decodeURIComponent(raw)))
    throw Error("Resolve all tenant and subdomain placeholders.");
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(url.protocol === "https:" || (privateRoute && url.protocol === "http:"))
  )
    throw Error("Use an HTTPS demo endpoint or a private HTTP route.");
  if (!privateRoute) {
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      !host.includes(".") ||
      host.startsWith("[") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      [
        "0.0.0.0/8",
        "10.0.0.0/8",
        "100.64.0.0/10",
        "127.0.0.0/8",
        "169.254.0.0/16",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "224.0.0.0/4",
      ].some((c) => inRange(host, c))
    )
      throw Error("Choose a public demo hostname or bind a private network.");
  }
  return url;
}
const ipv4 = (host: string) => {
  const parts = host.split(".");
  if (
    parts.length !== 4 ||
    parts.some((s) => !/^\d{1,3}$/.test(s) || Number(s) > 255)
  )
    return null;
  return parts.reduce((n, p) => n * 256 + Number(p), 0);
};
function inRange(host: string, range: string) {
  const [base, bits] = range.split("/"),
    a = ipv4(host),
    b = ipv4(base);
  if (a === null || b === null || !/^\d+$/.test(bits) || +bits > 32)
    return false;
  return (
    Math.floor(a / 2 ** (32 - Number(bits))) ===
    Math.floor(b / 2 ** (32 - Number(bits)))
  );
}
const b64url = (b: ArrayBuffer) =>
  base64(b).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const part = (v: unknown) => b64url(utf8(JSON.stringify(v)).buffer);
export function createConnectorDemo(
  org: Organization,
  ingest: (
    kind: string,
    actor: string,
    metadata?: Record<string, string>,
  ) => Promise<void>,
  now = Date.now,
) {
  const providers: Provider[] = [],
    networks: Network[] = [],
    connectors: Connector[] = [];
  const agents = new Map<string, { version: number; next: number }>();
  const connections = new Set<string>(),
    expiry = new Map<string, number>(),
    locks = new Map<string, Promise<void>>();
  let refreshes = 0;
  let pair: Promise<CryptoKeyPair> | undefined;
  const signer = () =>
    (pair ??= crypto.subtle.generateKey("Ed25519", false, [
      "sign",
      "verify",
    ]) as Promise<CryptoKeyPair>);
  const kid = "demo/" + org.id + "/gateway";
  const ready = (n: Network) =>
    n.heartbeat !== null && now() - n.heartbeat < 30000;
  function network(id: string) {
    const n = networks.find((n) => n.id === id);
    if (!n) throw Error("Unknown private network.");
    return n;
  }
  function provider(id: string) {
    const p = providers.find((p) => p.id === id);
    if (!p) throw Error("Choose a registered demo provider.");
    return p;
  }
  async function resolve(id: string, consume: (buffer: Uint8Array) => void) {
    const p = provider(id);
    const buffer = crypto.getRandomValues(new Uint8Array(24));
    try {
      p.resolutions++;
      consume(buffer);
    } finally {
      buffer.fill(0);
    }
  }
  async function refresh(key: string, actor: string) {
    if ((expiry.get(key) ?? 0) - now() >= 60000) return;
    let pending = locks.get(key);
    if (!pending) {
      pending = Promise.resolve()
        .then(async () => {
          await ingest("Credential refresh", actor);
          expiry.set(key, now() + 3600000);
          refreshes++;
        })
        .finally(() => locks.delete(key));
      locks.set(key, pending);
    }
    await pending;
  }
  return {
    register(vendor: Provider["vendor"]) {
      const p = {
        id: crypto.randomUUID(),
        vendor,
        trust: vendor === vendors[0] ? crypto.randomUUID() : "",
        resolutions: 0,
      };
      providers.push(p);
      return p.id;
    },
    rotateTrust(id: string) {
      const p = provider(id);
      if (p.vendor !== vendors[0]) throw Error("Choose an AWS provider.");
      p.trust = crypto.randomUUID();
    },
    async testSecretProvider(id: string) {
      await resolve(id, () => {});
    },
    createNetwork(name: string, hosts: string[], cidrs: string[] = []) {
      if (
        !name.trim() ||
        (!hosts.length && !cidrs.length) ||
        hosts.some((h) => !/^[-a-z0-9.]+$/i.test(h)) ||
        cidrs.some((c) => !inRange(c.split("/")[0], c))
      )
        throw Error("Enter a name and valid allowed hosts or IPv4 ranges.");
      const id = crypto.randomUUID();
      networks.push({
        id,
        name,
        hosts: hosts.map((h) => h.toLowerCase()),
        cidrs,
        enrollment: 1,
        heartbeat: null,
      });
      return id;
    },
    heartbeat(id: string, version: number) {
      const n = network(id);
      if (version !== n.enrollment) throw Error("Enrollment rotated.");
      n.heartbeat = now();
    },
    startAgent(id: string) {
      const n = network(id);
      n.heartbeat = now();
      agents.set(id, { version: n.enrollment, next: now() + 15000 });
    },
    pulse() {
      for (const [id, agent] of agents) {
        const n = network(id);
        if (agent.version === n.enrollment && now() >= agent.next) {
          n.heartbeat = now();
          agent.next = now() + 15000;
        }
      }
    },
    disconnect(id: string) {
      agents.delete(id);
      network(id).heartbeat = null;
    },
    rotateEnrollment(id: string) {
      const n = network(id);
      agents.delete(id);
      n.enrollment++;
      n.heartbeat = null;
    },
    listReadyPrivateNetworks(orgId: string) {
      return orgId === org.id ? structuredClone(networks.filter(ready)) : [];
    },
    install(
      input: Pick<Connector, "name" | "url" | "mode"> &
        Partial<Omit<Connector, "name" | "url" | "mode" | "id" | "attached">>,
    ) {
      const n = input.network ? network(input.network) : null;
      const url = endpoint(input.url, !!n);
      const connectMs = input.connectMs ?? 5000,
        requestMs = input.requestMs ?? 60000;
      if (
        ![connectMs, requestMs].every(
          (v) => Number.isInteger(v) && v > 0 && v <= 300000,
        )
      )
        throw Error("Timeout must be 1 to 300000 ms.");
      if (input.mode === "External provider") provider(input.provider ?? "");
      let oauth = input.oauth;
      if (input.mode === "Custom OAuth") {
        if (!oauth?.clientId.trim() || !oauth.scopes.length)
          throw Error("Configure a synthetic OAuth application.");
        endpoint(oauth.authorizationUrl, false);
        endpoint(oauth.tokenUrl, false);
        oauth = {
          ...oauth,
          callback: "demo://" + org.region.toLowerCase() + "/oauth/callback",
        };
      }
      const id = crypto.randomUUID();
      connectors.push({
        id,
        name: input.name,
        url: url.href,
        mode: input.mode,
        prefix: input.prefix ?? "Bearer ",
        provider: input.provider ?? "",
        network: n?.id ?? "",
        attached: false,
        connectMs,
        requestMs,
        kind: input.kind ?? "Remote",
        oauth,
      });
      return id;
    },
    attach(id: string, on: boolean) {
      const c = connectors.find((x) => x.id === id);
      if (!c) throw Error("Unknown connector.");
      c.attached = on;
    },
    connectUser(id: string, actor: string) {
      if (
        !connectors.some((c) => c.id === id) ||
        !org.members.some((m) => m.id === actor && m.status === "active")
      )
        throw Error("Invalid connection.");
      connections.add(
        id +
          ":" +
          actor +
          ":" +
          org.members.find((m) => m.id === actor)!.version,
      );
    },
    connected(id: string, actor: string, workload = false) {
      const c = connectors.find((c) => c.id === id),
        m = org.members.find((m) => m.id === actor && m.status === "active");
      return (
        !!c &&
        (!!m || workload) &&
        (![
          "Personal API key",
          "Personal environment",
          "Managed OAuth",
          "Custom OAuth",
        ].includes(c.mode) ||
          connections.has(id + ":" + actor + ":" + m?.version))
      );
    },
    async invoke(
      id: string,
      actor: string,
      bundleCheck?: () => void,
      runtimeNetwork?: string,
      workload = false,
      metadata: Record<string, string> = {},
    ) {
      bundleCheck?.();
      const c = connectors.find((x) => x.id === id),
        m = org.members.find((m) => m.id === actor && m.status === "active");
      if (
        !c ||
        (!m && !workload) ||
        org.features.gateway_kill_switch_active ||
        (!bundleCheck && !c.attached && !effective(org, actor).has("*")) ||
        (!bundleCheck && c.attached && access(org, 0, actor) === "denied")
      )
        throw Error("Gateway access denied.");
      const host = new URL(c.url).hostname;
      const binding = runtimeNetwork || c.network;
      if (binding) {
        const n = network(binding);
        if (!ready(n)) throw Error("Private agent offline.");
        if (
          !n.hosts.includes(host) &&
          !n.cidrs.some((range) => inRange(host, range))
        )
          throw Error("Private route outside the allowlist.");
      }
      const userKey = id + ":" + actor + ":" + m?.version;
      if (
        [
          "Personal API key",
          "Personal environment",
          "Managed OAuth",
          "Custom OAuth",
        ].includes(c.mode) &&
        !connections.has(userKey)
      )
        throw Error("Connect the sample user first.");
      if (c.mode.includes("OAuth")) {
        await refresh(c.mode === "Service account OAuth" ? id : userKey, actor);
      }
      let proof = "Synthetic " + c.mode;
      if (c.mode === "External provider")
        await resolve(c.provider, (buffer) => {
          if (!buffer.length) throw Error("Provider unavailable.");
          proof = "Transient provider fixture applied";
        });
      if (c.mode === "Identity forwarding")
        proof = "Simulated identity exchange for " + actor;
      if (c.mode === "Personal environment")
        proof = "Synthetic environment applied for " + actor;
      const iat = Math.floor(now() / 1000),
        claims = {
          iss: "urn:tracefold:demo",
          aud: c.id,
          sub: actor,
          org_id: org.id,
          iat,
          exp: iat + 120,
          jti: crypto.randomUUID(),
        };
      const message =
        part({ alg: "EdDSA", typ: "JWT", kid }) + "." + part(claims);
      const keys = await signer(),
        signature = await crypto.subtle.sign(
          "Ed25519",
          keys.privateKey,
          utf8(message),
        );
      if (
        !(await crypto.subtle.verify(
          "Ed25519",
          keys.publicKey,
          signature,
          utf8(message),
        ))
      )
        throw Error("Demo signature failed.");
      bundleCheck?.();
      if (org.features.gateway_kill_switch_active)
        throw Error("Organization gateway paused.");
      await ingest("MCP tool call", actor, {
        ...metadata,
        source: "MCP Gateway",
        connector: id,
        outcome: "allowed",
      });
      return {
        claims,
        proof,
        token: message + "." + b64url(signature),
        prefix: c.prefix,
        route: binding ? "Simulated private relay" : "Simulated public route",
        stream: claims.jti,
      };
    },
    async jwks() {
      const key = await crypto.subtle.exportKey(
        "jwk",
        (await signer()).publicKey,
      );
      return { keys: [{ ...key, kid, alg: "EdDSA", use: "sig" }] };
    },
    snapshot() {
      return structuredClone({
        providers,
        networks: networks.map((n) => ({ ...n, ready: ready(n) })),
        connectors,
        refreshes,
      });
    },
  };
}
