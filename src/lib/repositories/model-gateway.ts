import { modelCatalog, harnessIds } from "../demo-data/catalog";
import { providerFixture, streamPreview } from "./inference-adapters";
import { createDeviceFlow } from "./device-flow";
import { z } from "zod";
import { access, effective } from "./enterprise-demo";
import type { Organization } from "@/lib/demo-data/organizations";
import type { createAuditDemo } from "./audit-demo";
import type { createVirtualMcp } from "./virtual-mcp";
export const providers = [
  "OpenAI",
  "Anthropic",
  "Fireworks",
  "Amazon Bedrock",
  "OpenAI-compatible",
] as const;
export const models = [
  "text-small",
  "text-large",
  "embed-small",
  ...modelCatalog.map((m) => m.id),
] as const;
export const harnesses = [
  "GitHub Copilot",
  "Cursor",
  "Claude Code",
  "Claude Desktop",
  "Codex",
  "ChatGPT Work",
  "OpenCode",
  "pi",
  "omp",
  ...harnessIds,
  "Agent SDKs",
  "Coworker Agents",
] as const;
const amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const policySchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
    provider: z.enum(providers),
    allowed: z.array(z.enum(models)).min(1),
    defaultModel: z.enum(models),
    budget: amount,
    cap: amount.nullable().default(null),
    overrides: z.record(z.string(), amount).default({}),
    agents: z.array(z.string()).default([]),
    entire: z.boolean().default(false),
    staging: z.boolean().default(false),
    seat: z.boolean().default(false),
  })
  .strict()
  .refine(
    (p) =>
      p.allowed.includes(p.defaultModel) &&
      (!p.seat || p.provider === "Anthropic"),
    "Check default model and seat provider.",
  );
type Policy = z.infer<typeof policySchema> & { resource: number };
type Audit = ReturnType<typeof createAuditDemo>;
export const endpoints = [
  "/v1/chat/completions",
  "/v1/responses",
  "/v1/embeddings",
  "/v1/models",
  "/v1/messages",
] as const;
export const sessionId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const part = z.union([
  z.string(),
  z.array(z.object({ type: z.literal("text"), text: z.string() })),
]);
const request = z.object({
  model: z.enum(models).optional(),
  input: z.string().max(8192).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["system", "user", "assistant"]),
        content: part,
      }),
    )
    .max(32)
    .optional(),
  stream: z.boolean().default(false),
});
export function microcents(usd: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(usd))
    throw Error("Enter USD with up to six decimal places.");
  const [whole, frac = ""] = usd.split(".");
  const value = Number(whole) * 1000000 + Number(frac.padEnd(6, "0"));
  return amount.parse(value);
}
export function createModelGateway(
  org: Organization,
  audit: Audit,
  v: ReturnType<typeof createVirtualMcp>,
  now: () => number,
  seal: (scope: string) => Promise<() => Promise<void>>,
) {
  const deviceFlow = createDeviceFlow(now);
  const policies = new Map<string, Policy>(),
    seats = new Map<string, { version: number; open: () => Promise<void> }>(),
    keys = new Map<
      string,
      { policy: string; actor: string; version: number; expires?: number }
    >(),
    ledger: { policy: string; actor: string; month: string; cost: number }[] =
      [],
    reserved = new Map<string, number>();
  function manage(actor: string) {
    const p = effective(org, actor);
    if (!p.has("*") && !p.has("org:llm_gateway:manage"))
      throw Error("LLM gateway management permission required.");
  }
  function get(id: string) {
    const p = policies.get(id);
    if (!p) throw Error("Unknown LLM policy.");
    return p;
  }
  function authorized(p: Policy, actor: string) {
    const workload = v.governance.agents.state(actor);
    return workload
      ? workload.active && p.agents.includes(actor) && !p.staging
      : access(org, p.resource, actor) !== "denied" &&
          (!p.staging || access(org, p.resource, actor) === "can_edit");
  }
  function usage(
    id: string,
    actor?: string,
    month = new Date(now()).toISOString().slice(0, 7),
  ) {
    return ledger
      .filter(
        (r) =>
          r.policy === id && r.month === month && (!actor || r.actor === actor),
      )
      .reduce((n, r) => n + r.cost, 0);
  }
  const member = (actor: string) =>
    org.members.find((m) => m.id === actor && m.status === "active");
  function canUse(actor: string, id: string) {
    return !!member(actor) && authorized(get(id), actor);
  }
  return {
    device: {
      begin: (id: string, challenge: string) => {
        get(id);
        return deviceFlow.begin(id, challenge);
      },
      approve: (code: string, actor: string) =>
        deviceFlow.approve(code, actor, canUse),
      async exchange(code: string, verifier: string) {
        const grant = await deviceFlow.exchange(code, verifier, canUse),
          m = member(grant.actor);
        if (!m) throw Error("Member inactive.");
        const handle = "demo_device_" + crypto.randomUUID();
        keys.set(handle, { ...grant, version: m.version });
        return handle;
      },
    },
    save(actor: string, input: unknown) {
      manage(actor);
      const p = policySchema.parse(input),
        old = policies.get(p.id);
      if (old && access(org, old.resource, actor) !== "can_edit")
        throw Error("Policy edit access required.");
      const resource =
        old?.resource ??
        org.resources.push({
          name: "LLM policy · " + p.id,
          entire: p.entire,
          grants: [{ type: "user", id: actor, level: "can_edit" }],
        }) - 1;
      org.resources[resource].entire = p.entire;
      policies.set(p.id, { ...p, resource });
    },
    checkBinding(actor: string, id: string) {
      manage(actor);
      const p = get(id);
      if (p.staging || p.seat || access(org, p.resource, actor) !== "can_edit")
        throw Error("Choose an editable, active organization policy.");
    },
    bindAgent(actor: string, id: string, agent: string) {
      this.checkBinding(actor, id);
      const p = get(id);
      if (!v.governance.agents.state(agent)) throw Error("Unknown agent.");
      if (!p.agents.includes(agent)) p.agents.push(agent);
    },
    list: (actor: string) =>
      structuredClone(
        [...policies.values()].filter((p) => authorized(p, actor)),
      ),
    async linkSeat(actor: string) {
      const m = member(actor);
      if (!m) throw Error("Active membership required.");
      const version = m.version;
      seats.set(actor, { version, open: await seal("claude-seat:" + actor) });
    },
    issue(actor: string, id: string, caller: string) {
      manage(actor);
      const m = member(caller);
      if (
        access(org, get(id).resource, actor) !== "can_edit" ||
        !m ||
        !authorized(get(id), caller)
      )
        throw Error("Policy access required.");
      const key = "demo_sdk_" + crypto.randomUUID();
      keys.set(key, { policy: id, actor: caller, version: m.version });
      return key;
    },
    usage,
    async infer(
      id: string,
      actor: string,
      path: (typeof endpoints)[number],
      body: unknown,
      context: {
        session: string;
        harness: (typeof harnesses)[number];
        signal?: AbortSignal;
        handle?: string;
        workload?: string;
      },
    ) {
      const { session, harness, signal } = context;
      sessionId.parse(session);
      z.enum(harnesses).parse(harness);
      z.enum(endpoints).parse(path);
      if (context.handle) {
        const k = keys.get(context.handle);
        if (
          !k ||
          (k.expires !== undefined && k.expires <= now()) ||
          k.policy !== id ||
          member(k.actor)?.version !== k.version
        )
          throw Error("SDK fixture rejected.");
        actor = k.actor;
      }
      if (actor.startsWith("agent:")) {
        const a = v.governance.agents.state(actor);
        if (
          !a ||
          !context.workload ||
          (await v.governance.agents.resolve(context.workload, a.bundle)).id !==
            actor
        )
          throw Error("Workload fixture required.");
      }
      const p = get(id);
      let model = p.defaultModel;
      const meta = () => ({
        source: "LLM Gateway",
        policy: id,
        provider: p.provider,
        model,
        harness,
        session,
      });
      try {
        if (!org.features.llm_gateway_enabled || !authorized(p, actor))
          throw Error("LLM gateway access denied.");
        signal?.throwIfAborted();
        if (path === "/v1/models") {
          await audit.ingest("llm.models", actor, {
            ...meta(),
            outcome: "allowed",
          });
          return {
            object: "list",
            data: p.allowed.map((id) => ({ id, object: "model" })),
          };
        }
        const b = request.parse(body);
        model = b.model ?? p.defaultModel;
        if (
          !p.allowed.includes(model) ||
          (path === "/v1/embeddings") !== (model === "embed-small")
        )
          throw Error("Model unavailable for this request.");
        const prompt =
          b.input ??
          b.messages
            ?.map((m) =>
              typeof m.content === "string"
                ? m.content
                : m.content.map((c) => c.text).join(""),
            )
            .join("\n");
        if (!prompt || prompt.length > 8192)
          throw Error("Supply a sample input of 1 to 8192 characters.");
        if (b.stream && path === "/v1/embeddings")
          throw Error("Embedding fixtures use synchronous responses.");
        if (p.seat) {
          const seat = seats.get(actor);
          if (!seat || member(actor)?.version !== seat.version)
            throw Error("Link a demo Claude seat first.");
          await seat.open();
        }
        const start = performance.now(),
          native = providerFixture(
            p.provider,
            model,
            prompt,
            path === "/v1/embeddings",
          ),
          input_tokens = Math.ceil(new TextEncoder().encode(prompt).length / 4),
          output_tokens = model === "embed-small" ? 0 : 8,
          cached_tokens = Math.floor(input_tokens / 4),
          reasoning_tokens = model === "text-large" ? 2 : 0;
        const catalogModel = modelCatalog.find((m) => m.id === model);
        const cost = catalogModel
          ? Math.round(
              input_tokens * catalogModel.input_usd_per_million +
                output_tokens * catalogModel.output_usd_per_million,
            )
          : (input_tokens - cached_tokens) * 2 +
            cached_tokens +
            output_tokens * (model === "text-large" ? 8 : 4);
        const month = new Date(now()).toISOString().slice(0, 7),
          bucket = JSON.stringify([month, id]),
          personal = JSON.stringify([month, id, actor]),
          cap = p.overrides[actor] ?? p.cap;
        for (const [key, spent, max] of [
          [bucket, usage(id, undefined, month), p.budget],
          [personal, usage(id, actor, month), cap],
        ] as const)
          if (max !== null && spent + (reserved.get(key) ?? 0) + cost > max)
            throw Error("Monthly budget reached.");
        for (const key of [bucket, personal])
          reserved.set(key, (reserved.get(key) ?? 0) + cost);
        try {
          const upstream = performance.now();
          await Promise.resolve();
          signal?.throwIfAborted();
          if (
            !org.features.llm_gateway_enabled ||
            get(id) !== p ||
            !authorized(get(id), actor)
          )
            throw Error("Access revoked.");
          const completion = "Synthetic response from " + model + ".",
            meter = {
              input_tokens,
              output_tokens,
              cached_tokens,
              reasoning_tokens,
            },
            latency_ms = performance.now() - start,
            gateway_overhead_ms = Math.max(
              0,
              latency_ms - (performance.now() - upstream),
            );
          const output =
            path === "/v1/messages"
              ? {
                  type: "message",
                  content: [{ type: "text", text: completion }],
                }
              : path === "/v1/embeddings"
                ? {
                    object: "list",
                    data: [
                      { object: "embedding", embedding: [0.25, 0.5, 0.75] },
                    ],
                  }
                : path === "/v1/responses"
                  ? {
                      object: "response",
                      output: [
                        {
                          type: "message",
                          content: [{ type: "output_text", text: completion }],
                        },
                      ],
                    }
                  : {
                      object: "chat.completion",
                      choices: [
                        { message: { role: "assistant", content: completion } },
                      ],
                    };
          await audit.ingest(
            "llm.inference",
            actor,
            {
              ...meta(),
              ...(catalogModel ? { provider: catalogModel.provider } : {}),
              nativeOperation: native.operation,
              outcome: "allowed",
              ...meter,
              cost,
              latency_ms,
              gateway_overhead_ms,
              seat: p.seat,
              month,
            },
            { prompt, completion },
          );
          ledger.push({ policy: id, actor, month, cost });
          const result = { ...output, model, usage: meter };
          return b.stream
            ? streamPreview(path, completion, model, meter, signal)
            : result;
        } finally {
          for (const key of [bucket, personal]) {
            const left = (reserved.get(key) ?? 0) - cost;
            if (left) reserved.set(key, left);
            else reserved.delete(key);
          }
        }
      } catch (error) {
        await audit.ingest("llm.inference", actor, {
          ...meta(),
          outcome: signal?.aborted ? "aborted" : "rejected",
          cost: 0,
        });
        throw error;
      }
    },
  };
}
