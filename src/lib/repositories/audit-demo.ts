import { exportFile } from "./export-preview";
import { createDemoVault } from "@/lib/security/demo-vault";
import { effective } from "./enterprise-demo";
import type { Organization } from "@/lib/demo-data/organizations";
import {
  base64,
  canonical,
  utf8,
  type SignedRecord,
  type Json,
} from "@/lib/security/signed-record";

export const destinations = [
  "Splunk HEC",
  "Microsoft Sentinel",
  "OpenTelemetry",
  "Amazon S3",
] as const;
export type Target = (typeof destinations)[number];
export const eventKinds = [
  "MCP tool call",
  "MCP skill read",
  "LLM inference",
  "Agent Monitor hook",
  "Manifest change",
  "Approval",
  "Patch Guard review",
  "Patch Guard override",
] as const;
const samples: Record<string, Record<string, string>> = {
  "MCP tool call": { arguments: "synthetic query", result: "synthetic result" },
  "LLM inference": {
    prompt: "synthetic prompt",
    completion: "synthetic completion",
  },
  "Agent Monitor hook": { command: "sample operation", file: "sample.txt" },
  "MCP skill read": { result: "synthetic skill description" },
};
async function keyring(vault: ReturnType<typeof createDemoVault>) {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const unwrap = await vault.wrapSigningKey(pair.privateKey);
  const pem =
    "-----BEGIN PUBLIC KEY-----\n" +
    base64(await crypto.subtle.exportKey("spki", pair.publicKey)) +
    "\n-----END PUBLIC KEY-----";
  return {
    pem,
    kid: crypto.randomUUID(),
    async sign(data: Uint8Array<ArrayBuffer>) {
      const key = await unwrap();
      return base64(await crypto.subtle.sign("Ed25519", key, data));
    },
  };
}
type Job = {
  item: SignedRecord;
  target: Target;
  due: number;
  attempts: number;
  size: number;
};
export function createAuditDemo(
  org: Organization,
  now = Date.now,
  vault = createDemoVault(org.id, now),
) {
  let keys: ReturnType<typeof keyring> | undefined;
  const signing = () => (keys ??= keyring(vault));
  let records: SignedRecord[] = [],
    queue: Job[] = [];
  const hourly = new Map<
    string,
    {
      hour: number;
      actor: string;
      source: string;
      calls: number;
      tokens: number;
      cost: number;
    }
  >();
  const enabled = new Set<Target>(),
    failed = new Set<Target>();
  let retentionDays = 30,
    logging = true,
    working = false;
  const deliveries: {
    target: Target;
    format: string;
    items: SignedRecord[];
    bytes: number;
  }[] = [];
  function purge() {
    const cutoff = now() - retentionDays * 86400000;
    for (const [key, row] of hourly)
      if (row.hour + 3600000 <= cutoff) hourly.delete(key);
    records = records.filter((e) => e.record.time >= cutoff);
    queue = queue.filter((j) => j.item.record.time >= cutoff);
    for (let i = deliveries.length - 1; i >= 0; i--) {
      const d = deliveries[i];
      d.items = d.items.filter((e) => e.record.time >= cutoff);
      if (!d.items.length) deliveries.splice(i, 1);
    }
  }
  function admin(actor: string) {
    if (!effective(org, actor).has("*"))
      throw Error("Demo Admin access required.");
  }
  return {
    async ingest(
      event: string,
      actor: string,
      metadata?: Record<string, Json>,
      payload?: Record<string, Json>,
    ) {
      const content = logging && !org.features.zdr_enabled;
      const stamp = now();
      const captured =
        content && payload ? structuredClone(payload) : undefined;
      const details = metadata ? structuredClone(metadata) : undefined;
      const key = await signing();
      const record: SignedRecord["record"] = {
        id: crypto.randomUUID(),
        org: org.id,
        kid: key.kid,
        time: stamp,
        actor,
        event,
      };
      record.metadata = {
        ...details,
        groups: org.groups
          .filter((g) => g.members.includes(actor))
          .map((g) => g.id),
      };
      if (actor.startsWith("agent:")) record.agent = { id: actor };
      if (captured) record.payload = captured;
      else if (content && samples[event])
        record.payload = { ...samples[event] };
      if (event.startsWith("Patch Guard"))
        record.detection = {
          category: "Personal information",
          confidence_band: "high",
          matched_data_type: "EMAIL_ADDRESS",
        };
      const bytes = utf8(canonical(record));
      const item = {
        record,
        record_hash: base64(await crypto.subtle.digest("SHA-256", bytes)),
        signature: await key.sign(bytes),
      };
      const size = utf8(JSON.stringify(item) + "\n").length;
      // Single synchronous commit to the in-memory log and its outbox.
      records.push(item);
      if (
        details &&
        ((event === "llm.inference" && details.outcome === "allowed") ||
          event === "agent_monitor.hook")
      ) {
        const hour = Math.floor(stamp / 3600000) * 3600000,
          source = String(details.source),
          key = JSON.stringify([hour, actor, source]);
        const row = hourly.get(key) ?? {
          hour,
          actor,
          source,
          calls: 0,
          tokens: 0,
          cost: 0,
        };
        row.calls++;
        row.tokens +=
          event === "llm.inference"
            ? Number(details.input_tokens) + Number(details.output_tokens)
            : Number(details.reportedTokens);
        if (event === "llm.inference") row.cost += Number(details.cost);
        hourly.set(key, row);
      }
      for (const target of enabled)
        queue.push({
          item,
          target,
          due: stamp + (target === "Amazon S3" ? 300000 : 0),
          attempts: 0,
          size,
        });
    },
    hourly(actor: string) {
      purge();
      const perms = effective(org, actor);
      if (!org.members.some((m) => m.id === actor && m.status === "active"))
        return [];
      return structuredClone(
        [...hourly.values()].filter(
          (r) =>
            r.actor === actor ||
            perms.has("*") ||
            perms.has("org:audit:view_all"),
        ),
      );
    },
    read(actor: string) {
      purge();
      const perms = effective(org, actor);
      if (!org.members.some((m) => m.id === actor && m.status === "active"))
        return [];
      return records
        .filter(
          (e) =>
            e.record.actor === actor ||
            perms.has("*") ||
            perms.has("org:audit:view_all"),
        )
        .map((e) => {
          const r = structuredClone(e.record);
          if (!perms.has("*") && !perms.has("org:audit:view_content"))
            delete r.payload;
          return r;
        });
    },
    async bundle(actor: string) {
      admin(actor);
      purge();
      return {
        publicKeyPem: (await signing()).pem,
        records: structuredClone(records),
      };
    },
    configureRetention(days: number) {
      if (!Number.isInteger(days) || days < 1 || days > 365)
        throw Error("Choose 1 to 365 days.");
      retentionDays = days;
      purge();
    },
    setLogging(value: boolean) {
      logging = value;
    },
    purge,
    configure(target: Target, on: boolean) {
      if (on) enabled.add(target);
      else {
        enabled.delete(target);
        queue = queue.filter((x) => x.target !== target);
      }
    },
    testDestination(target: Target) {
      return !failed.has(target);
    },
    setFailure(target: Target, on: boolean) {
      if (on) failed.add(target);
      else failed.delete(target);
    },
    async tick() {
      if (working) return;
      working = true;
      try {
        purge();
        for (const target of enabled) {
          const waiting = queue.filter((j) => j.target === target);
          const full =
            target === "Amazon S3" &&
            waiting.reduce((n, j) => n + j.size, 0) >= 10_000_000;
          const ready = waiting.filter(
            (j) => j.due <= now() || (full && !j.attempts),
          );
          if (!ready.length) continue;
          const batch: Job[] = [];
          let size = 0;
          for (const j of target === "Amazon S3" &&
          ready[0].due <= now() &&
          !ready[0].attempts
            ? waiting.filter((j) => !j.attempts || j.due <= now())
            : ready) {
            if (size + j.size > 10_000_000) break;
            batch.push(j);
            size += j.size;
          }
          if (failed.has(target)) {
            for (const j of batch) {
              j.attempts++;
              j.due =
                now() +
                Math.min(
                  300000,
                  1000 *
                    2 ** Math.min(9, j.attempts - 1) *
                    (1 + Math.random() * 0.2),
                );
            }
            continue;
          }
          const items = batch.map((j) => j.item);
          size = (await exportFile(target, items)).size;
          deliveries.push({
            target,
            format:
              target === "Amazon S3"
                ? "gzip JSONL"
                : target === "OpenTelemetry"
                  ? "OTLP preview"
                  : "Event preview",
            items,
            bytes: size,
          });
          const sent = new Set(batch);
          queue = queue.filter((j) => !sent.has(j));
        }
      } finally {
        working = false;
      }
    },
    snapshot() {
      purge();
      return {
        logging,
        retentionDays,
        enabled: [...enabled],
        pending: queue.length,
        retries: queue.filter((j) => j.attempts).length,
        delivered: deliveries.map((d) => ({
          target: d.target,
          format: d.format,
          count: d.items.length,
          bytes: d.bytes,
        })),
      };
    },
    exported(actor: string, target: Target) {
      admin(actor);
      purge();
      return structuredClone(
        deliveries.filter((d) => d.target === target).flatMap((d) => d.items),
      );
    },
  };
}
