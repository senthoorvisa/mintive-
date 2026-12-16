import { z } from "zod";
import type { Organization } from "@/lib/demo-data/organizations";
import { effective } from "./enterprise-demo";
import { sessionId } from "./model-gateway";
import type { createVirtualMcp } from "./virtual-mcp";
import type { createAuditDemo } from "./audit-demo";
import type { Phase } from "./policy-rules";
export const hooks: Record<string, Record<string, Phase>> = {
  "claude.ai": { inference: "prompt" },
  "Claude Cowork": { inference: "prompt" },
  "Claude Code": {
    PreToolUse: "preTool",
    PostToolUse: "postTool",
    UserPromptSubmit: "prompt",
  },
  Cursor: {
    beforeSubmitPrompt: "prompt",
    beforeShellExecution: "preTool",
    afterShellExecution: "postTool",
    beforeMCPExecution: "preTool",
    afterMCPExecution: "postTool",
    beforeReadFile: "preTool",
    afterAgentResponse: "postTool",
  },
  Codex: {
    prompt: "prompt",
    preTool: "preTool",
    postTool: "postTool",
    mcp: "preTool",
  },
  "GitHub Copilot": {
    prompt: "prompt",
    preTool: "preTool",
    postTool: "postTool",
    mcp: "preTool",
  },
};
const input = z.object({
  harness: z.string(),
  event: z.string(),
  tool: z
    .string()
    .regex(/^[\w.-]{1,64}$/)
    .default("prompt"),
  session: sessionId,
  text: z.string().max(8192),
  interactive: z.boolean().default(false),
  reportedTokens: z.number().int().min(0).max(10000000).default(0),
  routed: z.boolean().default(false),
});
export function createHookIngress(
  org: Organization,
  audit: ReturnType<typeof createAuditDemo>,
  v: ReturnType<typeof createVirtualMcp>,
) {
  let key = "";
  return {
    rotate(actor: string) {
      const p = effective(org, actor);
      if (!p.has("*") && !p.has("org:settings:manage"))
        throw Error("Settings permission required.");
      key = "llmorgkey_demo_" + crypto.randomUUID();
      return key;
    },
    endpoint: () => "demo://" + org.region.toLowerCase() + "/monitor/hooks",
    async receive(
      actor: string,
      region: string,
      env: Record<string, string>,
      body: unknown,
    ) {
      if (
        !key ||
        (env.PATCH_ORG_KEY ?? env.MINTMCP_ORG_KEY) !== key ||
        region !== org.region ||
        !org.members.some((m) => m.id === actor && m.status === "active")
      )
        throw Error("Hook fixture rejected.");
      const b = input.parse(body);
      const phase =
        Object.hasOwn(hooks, b.harness) &&
        Object.hasOwn(hooks[b.harness], b.event)
          ? hooks[b.harness][b.event]
          : null;
      if (!phase) throw Error("Unknown harness event.");
      const inferred = ["claude.ai", "Claude Cowork"].includes(b.harness);
      const result = await v.governance.policy(
        {
          bundle: "",
          connector: "",
          actor,
          tool: b.tool,
          clientIp: "192.0.2.1",
        },
        phase,
        b.text,
      );
      let action = result.effects.includes("block")
        ? "block"
        : result.effects.includes("ask_user")
          ? "ask_user"
          : result.effects.includes("mask")
            ? "mask"
            : result.effects.includes("flag")
              ? "flag"
              : result.effects.includes("notify")
                ? "notify"
                : "allow";
      if (
        action === "ask_user" &&
        (inferred || phase !== "preTool" || !b.interactive)
      )
        action = "block";
      const routed =
        b.routed ||
        audit
          .read("river")
          .some(
            (r) =>
              r.actor === actor &&
              r.event === "llm.inference" &&
              r.metadata?.session === b.session &&
              r.metadata.outcome === "allowed",
          );
      const display = env.PATCH_USER ?? env.MINTMCP_USER;
      const displayName = org.members.some((m) => m.name === display)
        ? display
        : undefined;
      await audit.ingest(
        "agent_monitor.hook",
        actor,
        {
          source: "Agent Monitor",
          harness: b.harness,
          session: b.session,
          tool: b.tool,
          outcome: action,
          hook: b.event,
          reportedTokens: b.reportedTokens,
          routed_via_gateway: routed,
          ...(displayName ? { displayName } : {}),
        },
        { sample: b.text },
      );
      return {
        action,
        reason:
          action === "block"
            ? "Blocked by the matching demo hook policy."
            : undefined,
        value: action === "mask" ? result.value : undefined,
        effects: result.effects,
      };
    },
  };
}
