export const featureNames = [
  "zdr_enabled",
  "llm_gateway_enabled",
  "mint_guard_enabled",
  "rate_limits_enabled",
  "coworker_agents_enabled",
  "gateway_kill_switch_active",
  "require_manual_tool_approval",
] as const;
export const permissions = [
  "org:guardrails:manage",
  "org:skills:create",
  "org:skills:manage",
  "org:llm_gateway:manage",
  "org:audit:view_all",
  "org:audit:view_content",
  "org:audit:export",
  "org:retention:manage",
  "org:members:manage",
  "org:roles:manage",
  "org:connectors:manage",
  "org:vmcp:manage",
  "org:agents:manage",
  "org:settings:manage",
] as const;
export type Status = "invited" | "active" | "suspended" | "deprovisioned";
export type Member = {
  id: string;
  name: string;
  role: string;
  status: Status;
  version: number;
  artifacts: { sessions: number; tokens: number; credentials: number };
};
export type Grant = {
  type: "user" | "directory_group";
  id: string;
  level: "can_edit" | "can_use";
};
export type Resource = { name: string; entire: boolean; grants: Grant[] };
export type Organization = {
  id: string;
  region: "US" | "EU";
  plan: string;
  features: Record<(typeof featureNames)[number], boolean>;
  members: Member[];
  groups: { id: string; members: string[]; role: string }[];
  roles: Record<string, string[]>;
  domains: { name: string; challenge: string; verified: boolean }[];
  provider: string;
  protocol: "SAML" | "OIDC";
  enforce: boolean;
  resources: Resource[];
};
export const providers = [
  "Okta",
  "Microsoft Entra ID",
  "Google Workspace",
  "OneLogin",
  "JumpCloud",
  "Auth0",
  "PingFederate",
];
export function seedOrganization(
  id: string,
  region: "US" | "EU",
): Organization {
  return {
    id,
    region,
    plan: "Enterprise demo",
    features: {
      zdr_enabled: false,
      llm_gateway_enabled: false,
      mint_guard_enabled: false,
      rate_limits_enabled: false,
      coworker_agents_enabled: false,
      gateway_kill_switch_active: false,
      require_manual_tool_approval: false,
    },
    roles: { Admin: ["*"], Member: [], Reviewer: ["org:audit:view_all"] },
    members: ["River", "Morgan", "Quinn"].map((name, i) => ({
      name,
      id: name.toLowerCase(),
      role: i ? "Member" : "Admin",
      status: i === 2 ? "invited" : "active",
      version: 1,
      artifacts:
        i === 2
          ? { sessions: 0, tokens: 0, credentials: 0 }
          : { sessions: 1, tokens: 1, credentials: 1 },
    })),
    groups: [],
    domains: [],
    provider: "Okta",
    protocol: "OIDC",
    enforce: false,
    resources: [
      { name: "Research virtual MCP", entire: false, grants: [] },
      { name: "Model usage policy", entire: false, grants: [] },
    ],
  };
}
