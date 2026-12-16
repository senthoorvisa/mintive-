import {
  canonical,
  base64,
  utf8,
  type Json,
} from "@/lib/security/signed-record";
export type ApprovalStatus =
  "created" | "approved" | "denied" | "expired" | "consumed";
type Request = {
  id: string;
  org: string;
  bundle: string;
  connector: string;
  tool: string;
  actor: string;
  hash: string;
  expires: number;
  status: ApprovalStatus;
};
export function createApprovals(
  org: string,
  now: () => number,
  log: (event: string, actor: string) => Promise<void>,
) {
  const requests = new Map<string, Request>();
  let tail = Promise.resolve();
  function serial<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  async function transition(r: Request, status: ApprovalStatus, actor: string) {
    await log("Approval " + status + " · " + r.id, actor);
    r.status = status;
  }
  async function expire(r: Request) {
    if (["created", "approved"].includes(r.status) && r.expires <= now())
      await transition(r, "expired", r.actor);
  }
  function get(id: string) {
    const r = requests.get(id);
    if (!r) throw Error("Unknown approval.");
    return r;
  }
  async function binding(
    bundle: string,
    connector: string,
    tool: string,
    args: Json,
  ) {
    return base64(
      await crypto.subtle.digest(
        "SHA-256",
        utf8([org, bundle, connector, tool, canonical(args)].join(":")),
      ),
    );
  }
  const waiters = new Map<string, Set<() => void>>();
  function notify(id: string) {
    waiters.get(id)?.forEach((fn) => fn());
    waiters.delete(id);
  }
  return {
    async request(
      bundle: string,
      connector: string,
      tool: string,
      args: Json,
      actor: string,
      ttl = 3600,
    ) {
      if (!Number.isInteger(ttl) || ttl < 30 || ttl > 86400)
        throw Error("Approval lifetime must be 30 to 86400 seconds.");
      const hash = await binding(bundle, connector, tool, args);
      const r: Request = {
        id: crypto.randomUUID(),
        org,
        bundle,
        connector,
        tool,
        actor,
        hash,
        expires: now() + ttl * 1000,
        status: "created",
      };
      await transition(r, "created", actor);
      requests.set(r.id, r);
      return r.id;
    },
    decide(id: string, actor: string, approve: boolean, separate: boolean) {
      return serial(async () => {
        const r = get(id);
        await expire(r);
        if (r.status !== "created" || (separate && r.actor === actor))
          throw Error("Approval decision unavailable.");
        await transition(r, approve ? "approved" : "denied", actor);
        notify(id);
      });
    },
    async consume(
      id: string,
      bundle: string,
      connector: string,
      tool: string,
      args: Json,
      actor: string,
    ) {
      const hash = await binding(bundle, connector, tool, args);
      return serial(async () => {
        const r = get(id);
        await expire(r);
        if (r.status !== "approved" || r.actor !== actor || hash !== r.hash)
          throw Error("A new matching approval is required.");
        await transition(r, "consumed", actor);
      });
    },
    wait(id: string, ms = 5000) {
      const r = get(id);
      if (r.status !== "created") return Promise.resolve(r.status);
      return new Promise<ApprovalStatus>((resolve) => {
        const listeners = waiters.get(id) ?? new Set();
        const done = () => {
          clearTimeout(timer);
          listeners.delete(done);
          if (!listeners.size) waiters.delete(id);
          resolve(r.status);
        };
        const timer = setTimeout(done, Math.max(0, Math.min(ms, 30000)));
        listeners.add(done);
        waiters.set(id, listeners);
      });
    },
    purge: () =>
      serial(async () => {
        for (const r of requests.values()) {
          await expire(r);
          if (r.status === "expired") notify(r.id);
        }
      }),
    list: () => structuredClone([...requests.values()]),
  };
}
