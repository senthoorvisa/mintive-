import { hostedSpec, type HostedSpec } from "@/types/hosted-demo";
type Revision = { number: number; spec: HostedSpec; created: number };
type Instance = {
  revisions: Revision[];
  live: number;
  healthy: Set<number>;
  logs: string[];
  provided: Set<string>;
};
export function createHostedRuntime(
  now: () => number,
  networkExists: (id: string) => boolean,
  memberVersion: (actor: string) => number | undefined,
  sealRegistry: () => Promise<{ iv: Uint8Array; ciphertext: ArrayBuffer }>,
) {
  const services = new Map<string, Instance>();
  const registry = new Map<
    string,
    Promise<{ iv: Uint8Array; ciphertext: ArrayBuffer }>
  >();
  const tickets = new Map<
    string,
    {
      id: string;
      actor: string;
      version: number;
      revision: number;
      name: string;
      until: number;
    }
  >();
  function get(id: string) {
    const s = services.get(id);
    if (!s) throw Error("Unknown hosted service.");
    return s;
  }
  function owner(spec: HostedSpec, name: string, actor: string) {
    return spec.personalEnv.includes(name)
      ? actor + ":" + memberVersion(actor)
      : "org";
  }
  function key(spec: HostedSpec, name: string, actor: string) {
    return owner(spec, name, actor) + ":" + name;
  }
  return {
    stage(id: string, input: unknown) {
      const spec = hostedSpec.parse(input);
      if (spec.network && !networkExists(spec.network))
        throw Error("Unknown private network.");
      const s: Instance = services.get(id) ?? {
        revisions: [],
        live: 0,
        healthy: new Set(),
        logs: [],
        provided: new Set(),
      };
      const number = s.revisions.length + 1;
      if (spec.source === "Private npm" && !registry.has(id))
        registry.set(id, sealRegistry());
      s.revisions.push({ number, spec, created: now() });
      s.logs.push("Staged revision " + number);
      services.set(id, s);
      return number;
    },
    async check(id: string, n: number, healthy: boolean) {
      const s = get(id);
      if (!s.revisions[n - 1] || n !== s.revisions.length || s.healthy.has(n))
        throw Error("Choose the latest staged revision.");
      if (s.revisions[n - 1].spec.source === "Private npm")
        await registry.get(id);
      if (s.revisions.length !== n) throw Error("A newer revision is staged.");
      if (healthy) {
        s.healthy.add(n);
        s.live = n;
      }
      s.logs.push(
        "Revision " + n + (healthy ? " serving" : " failed health check"),
      );
    },
    rollback(id: string, n: number) {
      const s = get(id);
      if (!s.healthy.has(n))
        throw Error("Choose a previously healthy revision.");
      s.live = n;
      s.logs.push("Restored revision " + n);
    },
    restart(id: string) {
      const s = get(id);
      if (!s.live) throw Error("No healthy revision.");
      s.logs.push("Restarted revision " + s.live);
    },
    submission(id: string, name: string, actor: string) {
      const s = get(id),
        r = s.revisions[s.live - 1],
        version = memberVersion(actor);
      if (
        version === undefined ||
        !r ||
        ![...r.spec.globalEnv, ...r.spec.personalEnv].includes(name)
      )
        throw Error("Unknown member or environment name.");
      const token = crypto.randomUUID();
      tickets.set(token, {
        id,
        actor,
        version,
        revision: r.number,
        name,
        until: now() + 600000,
      });
      return "#submission=" + token;
    },
    submit(link: string, actor: string) {
      const token = link.replace(/^#submission=/, ""),
        t = tickets.get(token);
      if (
        !t ||
        t.actor !== actor ||
        t.version !== memberVersion(actor) ||
        t.until <= now()
      )
        throw Error("Submission expired or unavailable for this member.");
      const s = get(t.id);
      if (t.revision !== s.live) throw Error("Revision changed.");
      tickets.delete(token);
      s.provided.add(key(s.revisions[s.live - 1].spec, t.name, actor));
      s.logs.push("Synthetic environment supplied");
    },
    readiness(id: string, actor: string) {
      const s = services.get(id);
      if (!s) return { healthy: true, missing: [] as string[], network: "" };
      const r = s.revisions[s.live - 1];
      return {
        healthy: !!r,
        missing: r
          ? [...r.spec.globalEnv, ...r.spec.personalEnv].filter(
              (n) => !s.provided.has(key(r.spec, n, actor)),
            )
          : [],
        network: r?.spec.network ?? "",
      };
    },
    inspect(id: string) {
      const s = get(id);
      return structuredClone({
        live: s.live,
        revisions: s.revisions,
        healthy: [...s.healthy],
        logs: s.logs,
      });
    },
    ownsLink: (link: string) => tickets.has(link.replace(/^#submission=/, "")),
    has: (id: string) => services.has(id),
  };
}
