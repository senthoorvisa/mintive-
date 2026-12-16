import { z } from "zod";
import { permissions } from "@/lib/demo-data/organizations";
export const scopes = {
  connectors: "org:connectors:manage",
  vmcps: "org:vmcp:manage",
  "tool-overrides": "org:vmcp:manage",
  "tool-approvals": "org:vmcp:manage",
  "access-lists": "org:vmcp:manage",
  "agent-identities": "org:agents:manage",
  "skill-attachments": "org:skills:manage",
  rules: "org:guardrails:manage",
  middleware: "org:guardrails:manage",
  "mint-guard-overrides": "org:guardrails:manage",
  "mint-guard-triage": "org:guardrails:manage",
  "llm-policies": "org:llm_gateway:manage",
  budgets: "org:llm_gateway:manage",
  coworkers: "org:agents:manage",
  "siem-destinations": "org:settings:manage",
} as const;
export type Kind = keyof typeof scopes;
export const permission = z.enum(permissions),
  kind = z.enum(Object.keys(scopes) as Kind[]);
const id = z.string().regex(/^[a-zA-Z0-9][\w.-]{0,79}$/),
  name = z.string().regex(/^[\w .-]{1,80}$/),
  secretRef = z
    .string()
    .regex(/^(?:vault:\/\/[\w-]+|provider:\/\/[\w-]+(?:\/[\w-]+)+)$/);
const enabled = z.boolean(),
  tool = id,
  vmcp = id,
  agent = id;
const specs = {
  connectors: z.strictObject({
    name,
    secretRef: secretRef.optional(),
    host: z
      .string()
      .regex(/^[\w.-]+\.test$/)
      .optional(),
  }),
  vmcps: z.strictObject({ name, connectors: z.array(id).default([]) }),
  "tool-overrides": z.strictObject({ vmcp, tool, enabled }),
  "tool-approvals": z.strictObject({ vmcp, tool, required: enabled }),
  "access-lists": z.strictObject({
    vmcp,
    members: z.array(id),
    level: z.enum(["can_use", "can_edit"]),
  }),
  "agent-identities": z.strictObject({ vmcp, name, enabled }),
  "skill-attachments": z.strictObject({ agent, skill: id, version: id }),
  rules: z.strictObject({
    tool,
    action: z.enum(["allow", "block", "flag", "mask"]),
    enabled,
  }),
  middleware: z.strictObject({
    vmcp,
    template: name,
    enabled,
    secretRef: secretRef.optional(),
  }),
  "mint-guard-overrides": z.strictObject({
    connector: id,
    direction: z.enum(["Request", "Response"]),
    mode: z.enum(["off", "monitoring", "enforcing"]),
  }),
  "mint-guard-triage": z.strictObject({
    finding: id,
    status: z.enum(["benign", "malicious"]),
  }),
  "llm-policies": z.strictObject({
    name,
    models: z.array(id).min(1),
    secretRef: secretRef.optional(),
  }),
  budgets: z.strictObject({
    policy: id,
    microcents: z.number().int().nonnegative(),
  }),
  coworkers: z.strictObject({
    name,
    repo: z.string().regex(/^[\w-]+\/[\w.-]+$/),
    allowed_tools: z.array(id).default([]),
    secretRef: secretRef.optional(),
  }),
  "siem-destinations": z.strictObject({
    name,
    enabled,
    secretRef: secretRef.optional(),
  }),
};
export const resource = z
  .strictObject({ kind, id, spec: z.unknown() })
  .transform((r) => ({ ...r, spec: specs[r.kind].parse(r.spec) }));
export const manifest = z.strictObject({
  resources: z.array(resource).max(250),
  prune: z.boolean().default(false),
});
export type Resource = z.infer<typeof resource>;
