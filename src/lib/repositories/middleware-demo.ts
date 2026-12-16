import { runMiddleware } from "@/lib/security/run-middleware";
import { z } from "zod";
import type { Json } from "@/lib/security/signed-record";
import type { CallContext, Phase } from "./policy-rules";
import { templates, starterSource } from "../demo-data/guardrail-templates";
export { templates, starterSource };
export function canonicalIp(raw: string) {
  if (!/^[0-9A-Fa-f.:]+$/.test(raw)) throw Error("Invalid IP address.");
  if (!raw.includes(":")) {
    if (
      !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(raw) ||
      raw.split(".").some((p) => Number(p) > 255)
    )
      throw Error("Invalid IPv4 address.");
    return raw.split(".").map(Number).join(".");
  }
  const host = new URL("https://[" + raw + "]").hostname.slice(1, -1);
  const mapped = /^::ffff:([\da-f]+):([\da-f]+)$/.exec(host);
  if (!mapped) return host;
  const n = parseInt(mapped[1], 16),
    m = parseInt(mapped[2], 16);
  return [n >> 8, n & 255, m >> 8, m & 255].join(".");
}
export const middlewareSchema = z
  .object({
    id: z.string().min(1),
    template: z.enum(templates),
    source: z.string().max(16384).optional(),
    scope: z.enum(["vmcp", "connector", "agent_monitor"]),
    target: z.string().min(1),
    bundle: z.string().default(""),
    phase: z.enum(["Pre", "Post", "prompt", "preTool", "postTool"]),
    allowed_domains: z
      .array(z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/))
      .default([]),
    ips: z.array(z.string()).default([]),
    failure_mode: z.enum(["fail_open", "fail_closed"]),
    timeout: z.number().int().min(1).max(5000).default(2000),
  })
  .strict();
type Config = z.infer<typeof middlewareSchema>;
export function createMiddleware(seal: () => Promise<unknown>) {
  const definitions = new Map<
      string,
      { versions: Config[]; pin: number; enabled: boolean }
    >(),
    secrets = new Map<string, unknown>();
  function get(id: string) {
    const d = definitions.get(id);
    if (!d) throw Error("Unknown middleware.");
    return d;
  }
  async function execute(
    r: Config,
    ctx: CallContext,
    value: Json,
    scenario: string,
  ) {
    const maskKey = ["Post", "postTool"].includes(r.phase)
      ? "maskedResult"
      : "maskedArguments";
    const source = r.source ?? starterSource(r.template);
    try {
      const out = await runMiddleware({
        source,
        context: {
          ...ctx,
          clientIp: canonicalIp(ctx.clientIp),
          value,
          ips: r.ips,
          maskKey,
        },
        domains: r.allowed_domains,
        timeout: r.timeout,
        scenario,
      });
      if (out.action === "allow") return { action: "allow", value };
      if (out.action === "block" && typeof out.reason === "string")
        return { action: "block", value, reason: out.reason };
      if (out.action === "mask" && Object.hasOwn(out, maskKey))
        return { action: "mask", value: out[maskKey] };
      throw Error("Invalid decision.");
    } catch {
      return {
        action: r.failure_mode === "fail_open" ? "fail_open" : "block",
        value,
        reason: "Middleware unavailable.",
      };
    }
  }
  return {
    save(input: unknown) {
      const r = middlewareSchema.parse(input);
      r.ips = r.ips.map(canonicalIp);
      const d = definitions.get(r.id) ?? {
        versions: [],
        pin: 0,
        enabled: true,
      };
      d.versions.push(r);
      d.pin = d.versions.length;
      definitions.set(r.id, d);
      return d.pin;
    },
    pin(id: string, v: number) {
      const d = get(id);
      if (!d.versions[v - 1]) throw Error("Unknown middleware version.");
      d.pin = v;
    },
    enable(id: string, on: boolean) {
      get(id).enabled = on;
    },
    async secret(id: string) {
      get(id);
      secrets.set(id, await seal());
    },
    list() {
      return structuredClone(
        [...definitions].map(([id, d]) => ({
          id,
          ...d,
          hasSecret: secrets.has(id),
        })),
      );
    },
    dryrun(id: string, ctx: CallContext, value: Json, scenario = "clean") {
      const d = get(id);
      return execute(d.versions[d.pin - 1], ctx, value, scenario);
    },
    async apply(
      ctx: CallContext,
      phase: Phase,
      data: Json,
      scenario: string,
      bindings: string[],
    ) {
      let value = data;
      const effects: string[] = [];
      for (const [id, d] of definitions) {
        const r = d.versions[d.pin - 1];
        if (!d.enabled || r.phase !== phase) continue;
        const scoped =
          r.scope === "vmcp"
            ? r.target === ctx.bundle
            : r.scope === "connector"
              ? r.target === ctx.connector &&
                (!r.bundle || r.bundle === ctx.bundle)
              : ["prompt", "preTool", "postTool"].includes(phase) &&
                [ctx.actor, "*"].includes(r.target);
        if (!scoped && !bindings.includes(id)) continue;
        const out = await execute(r, ctx, value, scenario);
        effects.push(out.action);
        value = out.value;
        if (out.action === "block") break;
      }
      return { value, effects };
    },
  };
}
