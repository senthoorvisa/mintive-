import { utf8, base64 } from "@/lib/security/signed-record";
export const categories = [
  "prompt_injection",
  "credentials_secrets",
  "pii",
  "harmful_content",
] as const;
export const modes = ["off", "monitoring", "enforcing"] as const;
export type Direction = "Request" | "Response";
type Mode = (typeof modes)[number];
type Category = (typeof categories)[number];
export const samples = {
  clean: null,
  injection: { category: "prompt_injection", entity: "INSTRUCTION" },
  email: { category: "pii", entity: "EMAIL_ADDRESS" },
  phone: { category: "pii", entity: "PHONE_NUMBER" },
  ssn: { category: "pii", entity: "SSN" },
  card: { category: "pii", entity: "PAYMENT_CARD" },
  secret: { category: "credentials_secrets", entity: "API_KEY" },
  harmful: { category: "harmful_content", entity: "CONTENT" },
} as const;
export type Sample = keyof typeof samples;
type Finding = {
  id: string;
  time: number;
  connector: string;
  tool: string;
  direction: Direction;
  category: Category;
  entity: string;
  confidence_band: "high" | "low";
  decision: string;
  status: "open" | "benign" | "malicious";
};
export function createScreening(
  now: () => number,
  manage: (actor: string) => void,
  log: (
    event: string,
    actor: string,
    metadata?: Record<string, string>,
  ) => Promise<void>,
  onConfigure?: (active: boolean) => void,
) {
  let mode: Mode = "off";
  const overrides = new Map<string, Mode>(),
    ignores = new Map<string, Map<string, Set<string>>>(),
    findings: Finding[] = [];
  const read = (start = now() - 7 * 86400000, end = now()) =>
    findings.filter((f) => f.time >= start && f.time <= end);
  return {
    mode: () => mode,
    getOverride: (c: string, d: Direction) => overrides.get(c + d) ?? "inherit",
    setMode(actor: string, next: Mode) {
      manage(actor);
      mode = next;
      onConfigure?.(
        mode !== "off" || [...overrides.values()].some((v) => v !== "off"),
      );
    },
    override(actor: string, c: string, d: Direction, m: Mode | "inherit") {
      manage(actor);
      if (m === "inherit") overrides.delete(c + d);
      else overrides.set(c + d, m);
      onConfigure?.(
        mode !== "off" || [...overrides.values()].some((v) => v !== "off"),
      );
    },
    async ignore(
      actor: string,
      c: string,
      t: string,
      entity: string,
      on: boolean,
    ) {
      manage(actor);
      if (!["EMAIL_ADDRESS", "PHONE_NUMBER"].includes(entity))
        throw Error("This entity cannot be ignored.");
      const tools = ignores.get(c) ?? new Map<string, Set<string>>();
      const set = tools.get(t) ?? new Set<string>();
      if (on && !tools.has(t) && tools.size >= 50)
        throw Error("Maximum 50 tools per connector.");
      if (on) set.add(entity);
      else set.delete(entity);
      if (set.size) tools.set(t, set);
      else tools.delete(t);
      ignores.set(c, tools);
      await log("Result ignore updated", actor);
    },
    async screen(
      c: string,
      t: string,
      d: Direction,
      sample: Sample,
      actor: string,
      secondary: "confirmed" | "dismissed" | "timeout" = "confirmed",
      confidence: "high" | "low" = "high",
    ) {
      const m = overrides.get(c + d) ?? mode;
      if (m === "off") return "off";
      if (secondary === "timeout") {
        await log("Screening fixture fail_open", actor);
        return "fail_open";
      }
      const f = samples[sample];
      if (!f) return "allow";
      if (
        d === "Response" &&
        f.category === "pii" &&
        ignores.get(c)?.get(t)?.has(f.entity)
      )
        return "ignored";
      const high = f.category === "prompt_injection" && confidence === "high";
      const decision = high
        ? m === "monitoring"
          ? "would_block"
          : secondary === "confirmed"
            ? "block"
            : "informational"
        : "informational";
      findings.push({
        id: crypto.randomUUID(),
        time: now(),
        connector: c,
        tool: t,
        direction: d,
        ...f,
        confidence_band: confidence,
        decision,
        status: "open",
      });
      await log(
        "Screening " + f.category + " " + f.entity + " " + decision,
        actor,
        {
          source: "MCP Gateway",
          connector: c,
          tool: t,
          category: f.category,
          outcome: decision,
        },
      );
      return decision;
    },
    view(start?: number, end?: number) {
      const records = read(start, end),
        groups = new Map<string, Finding[]>();
      for (const f of records.filter(
        (f) => f.status === "open" && f.category === "prompt_injection",
      )) {
        const key = JSON.stringify([f.connector, f.tool]);
        groups.set(key, [...(groups.get(key) ?? []), f]);
      }
      return structuredClone({
        records,
        groups: [...groups.values()].sort((a, b) => b.length - a.length),
      });
    },
    async triage(
      actor: string,
      ids: string[],
      status: "benign" | "malicious",
      rationale: string,
    ) {
      manage(actor);
      if (rationale.length > 1000) throw Error("Use at most 1000 characters.");
      const selected = ids.map((id) => findings.find((f) => f.id === id));
      if (!selected.length || selected.some((f) => !f || f.status !== "open"))
        throw Error("Choose open findings.");
      const digest = base64(
        await crypto.subtle.digest("SHA-256", utf8(rationale)),
      );
      for (const f of selected) {
        await log(
          "Screening triage " +
            f!.id +
            " " +
            status +
            " rationale sha256 " +
            digest,
          actor,
        );
        f!.status = status;
      }
    },
  };
}
