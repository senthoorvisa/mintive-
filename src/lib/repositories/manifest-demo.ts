import { z } from "zod";
import { canonical, type Json } from "@/lib/security/signed-record";
export type ToolSpec = {
  name: string;
  description: string;
  inputSchema: Record<string, Json>;
};
export type Manifest = { instructions: string; tools: ToolSpec[] };
const manifestSchema = z
  .object({
    instructions: z.string().max(12000),
    tools: z
      .array(
        z
          .object({
            name: z.string(),
            description: z.string().max(12000),
            inputSchema: z.record(z.string(), z.json()),
          })
          .strict(),
      )
      .max(256),
  })
  .strict();
type Change = {
  field: string;
  before: string;
  removed: string;
  added: string;
  after: string;
};
function diff(field: string, a: string, b: string): Change {
  let start = 0,
    end = 0;
  const old = [...a],
    next = [...b];
  while (
    start < old.length &&
    start < next.length &&
    old[start] === next[start]
  )
    start++;
  while (
    end < old.length - start &&
    end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  )
    end++;
  return {
    field,
    before: old.slice(0, start).join(""),
    removed: old.slice(start, old.length - end).join(""),
    added: next.slice(start, next.length - end).join(""),
    after: old.slice(old.length - end).join(""),
  };
}
export function createManifestRegistry() {
  const history = new Map<string, Manifest[]>(),
    enabled = new Map<string, boolean>(),
    alerts: { connector: string; version: number; changes: Change[] }[] = [];
  function publish(id: string, value: Manifest, hold: boolean) {
    value = manifestSchema.parse(value);
    const names = value.tools.map((t) => t.name);
    if (
      names.some((n) => !/^[-a-zA-Z0-9_]{1,128}$/.test(n)) ||
      new Set(names).size !== names.length
    )
      throw Error("Tool names must be unique identifiers.");
    const versions = history.get(id) ?? [],
      prev = versions.at(-1) ?? { instructions: "", tools: [] };
    const changes: Change[] = [];
    if (prev.instructions !== value.instructions)
      changes.push(diff("instructions", prev.instructions, value.instructions));
    for (const name of new Set([...prev.tools.map((t) => t.name), ...names])) {
      const a = prev.tools.find((t) => t.name === name),
        b = value.tools.find((t) => t.name === name);
      if (!a || !b) {
        changes.push(diff(name, a ? canonical(a) : "", b ? canonical(b) : ""));
        if (b) enabled.set(id + ":" + name, !hold);
        else enabled.delete(id + ":" + name);
      } else
        for (const field of ["description", "inputSchema"] as const) {
          const left =
              field === "description"
                ? a.description
                : canonical(a.inputSchema),
            right =
              field === "description"
                ? b.description
                : canonical(b.inputSchema);
          if (left !== right)
            changes.push(diff(name + "." + field, left, right));
        }
    }
    if (changes.length || !versions.length) {
      versions.push(structuredClone(value));
      history.set(id, versions);
      if (changes.length)
        alerts.push({ connector: id, version: versions.length, changes });
    }
  }
  return {
    publish,
    versions: (id: string) => structuredClone(history.get(id) ?? []),
    alerts: () => structuredClone(alerts),
    allowed: (id: string, name: string) =>
      enabled.get(id + ":" + name) === true,
    set(id: string, name: string, on: boolean) {
      if (!enabled.has(id + ":" + name)) throw Error("Unknown tool.");
      enabled.set(id + ":" + name, on);
    },
  };
}
