import { RE2JS } from "re2js";
import { z } from "zod";
import { canonical, type Json } from "@/lib/security/signed-record";
export const phases = ["Pre", "Post", "prompt", "preTool", "postTool"] as const;
export type Phase = (typeof phases)[number];
export type CallContext = {
  bundle: string;
  connector: string;
  actor: string;
  tool: string;
  clientIp: string;
};
export const ruleSchema = z
  .object({
    id: z.string().min(1),
    scope: z.enum(["org", "vmcp", "connector", "agent_monitor"]),
    target: z.string().default(""),
    phase: z.enum(phases),
    tool: z.string().default(""),
    keyword: z.string().default(""),
    regex: z.string().max(128).default(""),
    field: z.string().default(""),
    equals: z.string().default(""),
    action: z.enum(["allow", "block", "mask", "notify", "flag", "ask_user"]),
    middleware: z.string().default(""),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (
      r.action === "ask_user" &&
      !(r.scope === "agent_monitor" && r.phase === "preTool")
    )
      ctx.addIssue({
        code: "custom",
        message: "ask_user requires a coding-agent pre-tool hook.",
      });
    if (
      (r.scope === "agent_monitor") !==
        ["prompt", "preTool", "postTool"].includes(r.phase) &&
      r.scope !== "org"
    )
      ctx.addIssue({ code: "custom", message: "Hook and scope mismatch." });
  });
export function createRules() {
  const rules = new Map<string, z.infer<typeof ruleSchema>>();
  return {
    save(input: unknown) {
      const r = ruleSchema.parse(input);
      if (r.regex) RE2JS.compile(r.regex);
      rules.set(r.id, r);
    },
    list: () => structuredClone([...rules.values()]),
    evaluate(ctx: CallContext, phase: Phase, data: Json) {
      let value = data;
      const effects: string[] = [],
        bindings: string[] = [];
      for (const r of rules.values()) {
        if (
          r.phase !== phase ||
          (r.scope === "agent_monitor" &&
            r.target &&
            r.target !== "*" &&
            r.target !== ctx.actor) ||
          (r.scope === "vmcp" && r.target !== ctx.bundle) ||
          (r.scope === "connector" && r.target !== ctx.connector) ||
          (r.tool && ctx.tool !== r.tool)
        )
          continue;
        const text = typeof value === "string" ? value : canonical(value);
        if (
          (r.keyword && !text.includes(r.keyword)) ||
          (r.regex && !RE2JS.compile(r.regex).test(text)) ||
          (r.field &&
            (!value ||
              typeof value !== "object" ||
              Array.isArray(value) ||
              !Object.hasOwn(value, r.field) ||
              String(value[r.field]) !== r.equals))
        )
          continue;
        effects.push(r.action);
        if (r.middleware) bindings.push(r.middleware);
        if (r.action === "mask") value = "[masked by demo rule]";
        if (r.action === "block" || r.action === "ask_user") break;
      }
      return { value, effects, bindings };
    },
  };
}
