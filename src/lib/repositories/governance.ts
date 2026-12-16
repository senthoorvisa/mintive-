import { detectSamples } from "@/lib/security/sample-screen";
import type { Organization } from "@/lib/demo-data/organizations";
import type { Json } from "@/lib/security/signed-record";
import { effective } from "./enterprise-demo";
import { createPrincipals } from "./agent-principals";
import { createScreening, type Sample } from "./screening-demo";
import { createLimits } from "./gateway-limits";
import { createRules, type CallContext, type Phase } from "./policy-rules";
import { createMiddleware } from "./middleware-demo";
import { createSkills } from "./skill-library";
export function createGovernance(
  org: Organization,
  now: () => number,
  log: (e: string, a: string) => Promise<void>,
  seal: () => Promise<unknown>,
) {
  const manage = (actor: string) => {
    const p = effective(org, actor);
    if (!p.has("*") && !p.has("org:guardrails:manage"))
      throw Error("Guardrail management permission required.");
  };
  const agents = createPrincipals(now),
    skills = createSkills(org, now, log),
    guard = createScreening(now, manage, log, (enabled) => {
      org.features.mint_guard_enabled = enabled;
    }),
    limits = createLimits(now, () => {
      org.features.rate_limits_enabled = true;
    }),
    rules = createRules(),
    middleware = createMiddleware(seal);
  type Fixture = {
    request: Sample;
    response: Sample;
    secondary: "confirmed" | "dismissed" | "timeout";
    middleware: "clean" | "flagged" | "timeout" | "error";
  };
  const fixtures = new Map<string, Fixture>();
  async function policy(
    ctx: CallContext,
    phase: Phase,
    data: Json,
    trace?: string[],
  ) {
    trace?.push(phase + " rules");
    const r = rules.evaluate(ctx, phase, data);
    if (r.effects.includes("block") || r.effects.includes("ask_user")) return r;
    trace?.push(phase + " middleware");
    const m = await middleware.apply(
      ctx,
      phase,
      r.value,
      fixtures.get(ctx.connector)?.middleware ?? "clean",
      r.bindings,
    );
    return { value: m.value, effects: [...r.effects, ...m.effects] };
  }
  async function phase(
    ctx: CallContext,
    d: "Request" | "Response",
    value: Json,
    trace?: string[],
  ) {
    trace?.push(
      d +
        " Patch Guard · " +
        (org.features.mint_guard_enabled ? "simulated" : "disabled"),
    );
    const f = fixtures.get(ctx.connector);
    const labels = new Set(
      org.features.mint_guard_enabled ? detectSamples(value) : [],
    );
    const configured = f?.[d === "Request" ? "request" : "response"];
    if (configured && org.features.mint_guard_enabled) labels.add(configured);
    let blocked = false;
    for (const label of labels) {
      const decision = await guard.screen(
        ctx.connector,
        ctx.tool,
        d,
        label,
        ctx.actor,
        f?.secondary,
      );
      if (decision === "block") blocked = true;
    }
    if (blocked)
      throw Error("Sample " + d.toLowerCase() + " blocked by Patch Guard.");
    const r = await policy(ctx, d === "Request" ? "Pre" : "Post", value, trace);
    for (const action of r.effects) await log("Policy " + action, ctx.actor);
    if (r.effects.includes("block"))
      throw Error("Sample call blocked by policy.");
    return r.value;
  }
  return {
    agents,
    skills,
    guard,
    limits,
    rules,
    middleware,
    manage,
    policy,
    phase,
    fixture(actor: string, connector: string, f: Fixture) {
      manage(actor);
      fixtures.set(connector, structuredClone(f));
    },
  };
}
