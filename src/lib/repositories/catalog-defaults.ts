import { z } from "zod";
import { builtin, skills, modelCatalog, defaults } from "../demo-data/catalog";
import type { Organization } from "../demo-data/organizations";
import type { createVirtualMcp } from "./virtual-mcp";
import type { createModelGateway } from "./model-gateway";
import type { createConnectorDemo } from "./connector-demo";
const actor = "river";
export function seedRuntime(
  org: Organization,
  v: ReturnType<typeof createVirtualMcp>,
  gateway: ReturnType<typeof createConnectorDemo>,
  llm: ReturnType<typeof createModelGateway>,
) {
  if (!v.store(actor).length) {
    const id = gateway.install({
      name: builtin.name,
      mode: "Shared API key",
      url: "https://builtin.example.test/mcp",
    });
    v.create(
      defaults.vmcp,
      defaults.display,
      "Run local echo and arithmetic tools.",
      actor,
    );
    v.attach(defaults.vmcp, id, "demo", actor);
    v.publish(
      id,
      { instructions: "Use fictional inputs only.", tools: builtin.tools },
      actor,
    );
    v.registerLocal(id, (tool, args) => {
      if (tool === "echo")
        return z.strictObject({ message: z.string().max(4096) }).parse(args)
          .message;
      const { a, b } = z
        .strictObject({ a: z.number(), b: z.number() })
        .parse(args);
      return z.number().parse(tool === "add" ? a + b : a * b);
    });
  }
  if (!llm.list(actor).length) {
    org.features.llm_gateway_enabled = true;
    llm.save(actor, {
      id: defaults.policy,
      provider: "OpenAI-compatible",
      allowed: modelCatalog.map((m) => m.id),
      defaultModel: modelCatalog[0].id,
      budget: 100000000,
      entire: true,
    });
  }
  const library = v.governance.skills;
  const installed = new Set(library.library(actor).map((s) => s.name));
  for (const skill of skills)
    if (!installed.has(skill.id))
      library.create(actor, [{ path: "SKILL.md", text: skill.markdown }]);
  library.setEnabled(actor, true);
}
