import type { createAuditDemo } from "./audit-demo";
import type { SignedRecord } from "@/lib/security/signed-record";
type Row = SignedRecord["record"];
export const dimensions = [
  "actor",
  "group",
  "source",
  "harness",
  "vmcp",
  "connector",
  "tool",
  "provider",
  "model",
  "outcome",
  "category",
  "session",
  "policy",
] as const;
type Key = (typeof dimensions)[number];
type Filter = Partial<Record<Key, string>> & { from?: number; until?: number };
function source(r: Row) {
  return String(
    r.metadata?.source ??
      (r.event.startsWith("MCP ")
        ? "MCP Gateway"
        : r.event === "LLM inference"
          ? "LLM Gateway"
          : r.event === "Agent Monitor hook"
            ? "Agent Monitor"
            : "Control plane"),
  );
}
function field(row: Row, key: Key) {
  return key === "source"
    ? source(row)
    : key === "actor"
      ? row.actor
      : (row.metadata?.[key] ??
        (key === "category" ? row.detection?.category : "") ??
        "");
}
export function createExplorer(audit: ReturnType<typeof createAuditDemo>) {
  function query(actor: string, filter: Filter = {}) {
    return audit
      .read(actor)
      .filter(
        (r) =>
          r.time >= (filter.from ?? 0) &&
          r.time <= (filter.until ?? Infinity) &&
          dimensions.every(
            (k) =>
              !filter[k] ||
              (k === "group"
                ? Array.isArray(r.metadata?.groups) &&
                  r.metadata.groups.includes(filter[k]!)
                : field(r, k) === filter[k]),
          ),
      )
      .sort((a, b) => a.time - b.time);
  }
  function aggregate(
    actor: string,
    kind: "spend" | "usage",
    dimension: Key,
    filter: Filter = {},
  ) {
    const output = new Map<
      string,
      {
        calls: number;
        input: number;
        output: number;
        cached: number;
        reasoning: number;
        microcents: number;
        latencyMs: number;
        overheadMs: number;
        reportedTokens: number;
      }
    >();
    for (const r of query(actor, filter)) {
      const m = r.metadata;
      if (
        !m ||
        (kind === "spend"
          ? r.event !== "llm.inference" || m.outcome !== "allowed"
          : r.event !== "agent_monitor.hook")
      )
        continue;
      const keys =
        dimension === "group" && Array.isArray(m.groups) && m.groups.length
          ? m.groups.map(String)
          : [String(field(r, dimension) || "Unassigned")];
      for (const key of keys) {
        const x = output.get(key) ?? {
          calls: 0,
          input: 0,
          output: 0,
          cached: 0,
          reasoning: 0,
          microcents: 0,
          latencyMs: 0,
          overheadMs: 0,
          reportedTokens: 0,
        };
        x.calls++;
        if (kind === "spend") {
          x.input += Number(m.input_tokens);
          x.output += Number(m.output_tokens);
          x.cached += Number(m.cached_tokens);
          x.reasoning += Number(m.reasoning_tokens);
          x.microcents += Number(m.cost);
          x.latencyMs += Number(m.latency_ms);
          x.overheadMs += Number(m.gateway_overhead_ms);
        } else x.reportedTokens += Number(m.reportedTokens);
        output.set(key, x);
      }
    }
    return [...output].map(([key, x]) => ({ key, ...x }));
  }
  return {
    query,
    aggregate,
    trace: (actor: string, session: string) => query(actor, { session }),
  };
}
