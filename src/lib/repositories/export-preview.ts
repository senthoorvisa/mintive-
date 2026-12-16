import type { SignedRecord } from "@/lib/security/signed-record";
import type { Target } from "./audit-demo";

export async function exportFile(target: Target, items: SignedRecord[]) {
  if (target === "Amazon S3") {
    const lines = items.map((item) => JSON.stringify(item)).join("\n") + "\n";
    return new Response(
      new Blob([lines]).stream().pipeThrough(new CompressionStream("gzip")),
    ).blob();
  }
  if (target === "Splunk HEC")
    return new Blob(
      [
        items
          .map((item) =>
            JSON.stringify({
              time: item.record.time / 1000,
              sourcetype: "tracefold:demo",
              event: item,
            }),
          )
          .join("\n"),
      ],
      { type: "application/x-ndjson" },
    );
  if (target === "Microsoft Sentinel")
    return new Blob(
      [
        JSON.stringify(
          items.map((item) => ({
            TimeGenerated: new Date(item.record.time).toISOString(),
            AuditRecord: item,
          })),
        ),
      ],
      { type: "application/json" },
    );
  const logs = items.map((item) => ({
    timeUnixNano: String(BigInt(item.record.time) * BigInt(1000000)),
    body: { stringValue: JSON.stringify(item) },
  }));
  const spans = items
    .filter(
      (item) =>
        item.record.event === "LLM inference" ||
        item.record.event === "llm.inference",
    )
    .map(({ record }) => ({
      name: "gen_ai.inference",
      attributes: Object.entries({
        "gen_ai.operation.name": "inference",
        "gen_ai.provider.name": record.metadata?.provider ?? "demo",
        "gen_ai.request.model": record.metadata?.model ?? "sample",
        "gen_ai.usage.input_tokens": record.metadata?.input_tokens ?? 0,
        "gen_ai.usage.output_tokens": record.metadata?.output_tokens ?? 0,
      }).map(([key, val]) => ({
        key,
        value:
          typeof val === "number"
            ? { intValue: String(val) }
            : { stringValue: String(val) },
      })),
      traceId: record.id.replaceAll("-", ""),
      spanId: record.id.replaceAll("-", "").slice(0, 16),
      startTimeUnixNano: String(BigInt(record.time) * BigInt(1000000)),
      endTimeUnixNano: String(
        BigInt(record.time) * BigInt(1000000) +
          BigInt(
            Math.round(Number(record.metadata?.latency_ms ?? 0) * 1000000),
          ),
      ),
    }));
  return new Blob(
    [
      JSON.stringify({
        logs: { resourceLogs: [{ scopeLogs: [{ logRecords: logs }] }] },
        traces: { resourceSpans: [{ scopeSpans: [{ spans }] }] },
      }),
    ],
    { type: "application/json" },
  );
}
