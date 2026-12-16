import { z } from "zod";
export const limitSchema = z
  .object({
    id: z.string().min(1),
    target: z.string().min(1),
    limit: z.number().int().min(1).max(1000000000),
    period: z.enum(["minute", "hour", "day"]),
    applies_to: z.enum(["each_caller", "everyone_combined"]),
    connector: z.string().default(""),
    tools: z.array(z.string()).default([]),
    mode: z.enum(["disabled", "monitor_only", "enforce"]),
    on_unavailable: z.enum(["allow", "block"]),
  })
  .strict();
type Limit = z.infer<typeof limitSchema>;
export function createLimits(now: () => number, onConfigure?: () => void) {
  const limits = new Map<string, Limit>(),
    buckets = new Map<string, { tokens: number; time: number }>();
  let available = true;
  return {
    set(input: unknown) {
      const r = limitSchema.parse(input);
      limits.set(r.id, r);
      onConfigure?.();
    },
    list: () => structuredClone([...limits.values()]),
    available(on: boolean) {
      available = on;
    },
    take(bundle: string, actor: string, connector: string, tool: string) {
      const pending = new Map<string, { tokens: number; time: number }>(),
        observations: string[] = [];
      const time = now();
      let retry = 0;
      for (const r of limits.values()) {
        if (
          r.mode === "disabled" ||
          (r.target !== "*" && r.target !== bundle && r.target !== actor) ||
          (r.connector && r.connector !== connector) ||
          (r.tools.length && !r.tools.includes(tool))
        )
          continue;
        if (!available) {
          if (r.mode === "enforce" && r.on_unavailable === "block")
            throw Error(
              "Tool call blocked because the rate limit service is unavailable. Please retry later.",
            );
          continue;
        }
        const key = JSON.stringify([
          bundle,
          r.id,
          r.mode,
          r.applies_to === "each_caller" ? actor : "*",
          r.connector,
          [...r.tools].sort(),
        ]);
        const window = { minute: 60000, hour: 3600000, day: 86400000 }[
            r.period
          ],
          old = buckets.get(key) ?? { tokens: r.limit, time };
        const tokens = Math.min(
          r.limit,
          old.tokens + (Math.max(0, time - old.time) * r.limit) / window,
        );
        if (tokens < 1) {
          if (r.mode === "enforce")
            retry = Math.max(
              retry,
              Math.ceil(((1 - tokens) * window) / r.limit / 1000),
            );
          else observations.push(r.id);
        }
        pending.set(key, { tokens: Math.max(0, tokens - 1), time });
      }
      if (retry)
        throw Error(
          "Tool call rate limit reached. Try again in " + retry + " seconds.",
        );
      for (const [k, v] of pending) buckets.set(k, v);
      return observations;
    },
  };
}
