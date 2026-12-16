import type { ToolSpec } from "../repositories/manifest-demo.ts";
export const providerIds = [
  "openai",
  "anthropic",
  "google",
  "bedrock",
  "fireworks",
  "openrouter",
  "openai_compatible",
] as const;
export const harnessIds = [
  "claude-agent-sdk",
  "codex-cli",
  "cursor-agent",
  "custom-mcp-agent",
] as const;
export const efforts = ["low", "medium", "high", "xhigh"] as const;
export type ProviderId = (typeof providerIds)[number];
// Reference fixtures only. These rates exclude tiers, caching and region adjustments.
function model(
  provider: ProviderId,
  id: string,
  context: number,
  input: number,
  output: number,
  vision = true,
  reasoning = true,
  effort: (typeof efforts)[number] = "medium",
) {
  return {
    id,
    provider,
    context_window: context,
    input_usd_per_million: input,
    output_usd_per_million: output,
    capabilities: { vision, reasoning, tools: true, streaming: true },
    effort,
    estimated: true,
  };
}
export const modelCatalog = [
  model("openai", "gpt-4.1", 1047576, 2, 8, true, false, "low"),
  model("openai", "gpt-5.3-codex", 400000, 1.75, 14, true, true, "xhigh"),
  model("openai", "gpt-5.2", 400000, 1.75, 14, true, true, "high"),
  model("openai", "gpt-5.2-mini", 400000, 0.25, 2),
  model("openai", "gpt-4.1-mini", 1047576, 0.4, 1.6, true, false, "low"),
  model("openai", "o4-mini", 200000, 1.1, 4.4),
  model("openai", "o3", 200000, 2, 8, true, true, "high"),
  model("anthropic", "claude-opus-4-6", 1000000, 5, 25, true, true, "high"),
  model("anthropic", "claude-sonnet-4-6", 1000000, 3, 15),
  model("anthropic", "claude-haiku-4-5", 200000, 1, 5, true, true, "low"),
  model("google", "gemini-2.5-pro", 1048576, 1.25, 10),
  model("google", "gemini-3-flash", 1048576, 0.5, 3),
  model(
    "google",
    "gemini-2.5-flash-lite",
    1048576,
    0.1,
    0.4,
    true,
    true,
    "low",
  ),
  model("google", "gemini-2.5-flash", 1048576, 0.3, 2.5),
  model("bedrock", "anthropic.claude-sonnet-4-6-v1", 1000000, 3, 15),
  model(
    "bedrock",
    "anthropic.claude-opus-4-6-v1",
    1000000,
    5,
    25,
    true,
    true,
    "high",
  ),
  model("bedrock", "amazon.nova-pro-v1", 300000, 0.8, 3.2, true, false),
  model(
    "bedrock",
    "meta.llama3-3-70b-instruct-v1",
    128000,
    0.72,
    0.72,
    false,
    false,
  ),
  model(
    "fireworks",
    "accounts/fireworks/models/llama-v3p3-70b-instruct",
    128000,
    0.9,
    0.9,
    false,
    false,
  ),
  model(
    "fireworks",
    "accounts/fireworks/models/deepseek-r1",
    128000,
    3,
    8,
    false,
    true,
    "high",
  ),
  model(
    "fireworks",
    "accounts/fireworks/models/qwen2p5-coder-32b-instruct",
    32768,
    0.9,
    0.9,
    false,
    false,
  ),
  model("openrouter", "openai/gpt-4.1", 1047576, 2, 8, true, false),
  model("openrouter", "anthropic/claude-sonnet-4.6", 1000000, 3, 15),
  model("openrouter", "google/gemini-2.5-pro", 1048576, 1.25, 10),
  model(
    "openrouter",
    "meta-llama/llama-3.3-70b-instruct",
    128000,
    0.3,
    0.4,
    false,
    false,
  ),
  model("openrouter", "deepseek/deepseek-r1", 128000, 0.7, 2.5, false, true),
  model("openai_compatible", "local-demo", 32768, 0, 0, false, false, "low"),
];
export const skills = [
  [
    "code-reviewer",
    "Review a change",
    "Summarize the diff. Identify regressions and name a test for each finding.",
  ],
  [
    "incident-triage",
    "Triage an incident",
    "Build a timeline from sample events. Group symptoms, affected services and next checks.",
  ],
  [
    "sql-data-analyst",
    "Analyze a dataset",
    "Describe the schema. Draft a read-only aggregate query and explain null handling.",
  ],
  [
    "pr-writer",
    "Draft a pull request",
    "Describe the motivation, changes, test evidence and rollback plan.",
  ],
  [
    "security-auditor",
    "Review access controls",
    "Compare granted roles with stated responsibilities and report excess access.",
  ],
  [
    "weekly-release-notes",
    "Write release notes",
    "Group merged changes by area and summarize customer impact and upgrade steps.",
  ],
].map(([id, name, body]) => ({
  id,
  name,
  kind: "skill" as const,
  markdown: "---\nname: " + id + "\ndescription: " + name + "\n---\n" + body,
}));
export const echoTools: ToolSpec[] = [
  {
    name: "echo",
    description: "Return the supplied message.",
    inputSchema: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
      additionalProperties: false,
    },
  },
  ...["add", "multiply"].map((name) => ({
    name,
    description: name === "add" ? "Add two numbers." : "Multiply two numbers.",
    inputSchema: {
      type: "object",
      properties: { a: { type: "number" }, b: { type: "number" } },
      required: ["a", "b"],
      additionalProperties: false,
    },
  })),
];
const categories = [
  "Developer & DevOps",
  "Data & Databases",
  "Business & Productivity",
];
const rows = [
  "GitHub|list_issues|repository",
  "GitLab|list_merge_requests|project",
  "Linear|search_issues|query",
  "Jira|get_issue|issueKey",
  "Sentry|list_errors|project",
  "Datadog|query_metrics|query",
  "PagerDuty|list_incidents|service",
  "CircleCI|list_pipelines|project",
  "Cloudflare|list_zones|account",
  "Supabase|list_tables|schema",
  "Playwright Browser|browser_snapshot|page|npx @playwright/mcp",
  "Filesystem|list_directory|path|npx @modelcontextprotocol/server-filesystem",
  "Git|git_status|repository|uvx mcp-server-git",
  "PostgreSQL|describe_table|table|uvx postgres-mcp",
  "Snowflake|list_schemas|database",
  "BigQuery|list_datasets|project",
  "MongoDB|list_collections|database|npx mongodb-mcp-server",
  "Redis|get_key|key|uvx redis-mcp-server",
  "Elasticsearch|search_index|index",
  "Salesforce|search_accounts|query",
  "HubSpot|find_contacts|query",
  "Stripe|list_invoices|customer",
  "Slack|search_messages|query",
  "Notion|search_pages|query",
  "Google Workspace (Drive, Gmail, Calendar)|find_files,search_mail,list_events|query",
  "Microsoft SharePoint|search_documents|query",
  "Microsoft Dynamics 365 Business Central|list_orders|company",
  "Freshservice|list_tickets|group",
  "incident.io|list_incidents|status",
  "Zendesk|search_tickets|query",
  "Intercom|search_conversations|query",
  "Brave Search|web_search|query",
];
export const connectors = rows.map((row, i) => {
  const [name, operations, field, command] = row.split("|"),
    id = name
      .split(" (")[0]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
  const auth = ["Git", "Filesystem", "Playwright Browser"].includes(name)
    ? "none"
    : i >= 13 && i <= 18
      ? "connection"
      : ["Datadog", "Brave Search", "Stripe", "PagerDuty"].includes(name)
        ? "api_key"
        : "oauth";
  const tools: ToolSpec[] = operations
    .split(",")
    .map((op) => ({
      name: op,
      description: op.replaceAll("_", " ") + " in " + name,
      inputSchema: {
        type: "object",
        properties: { [field]: { type: "string" } },
        required: [field],
        additionalProperties: false,
      },
    }));
  return {
    id,
    kind: "mcp" as const,
    name,
    category: categories[i < 13 ? 0 : i < 19 ? 1 : 2],
    icon: i < 13 ? "code" : i < 19 ? "database" : "briefcase",
    transport: command ? "stdio" : "http",
    source: command || "https://" + id + ".example.test/mcp",
    auth,
    required_fields:
      auth === "none" ? [] : auth === "oauth" ? ["account"] : [auth + "_ref"],
    tools,
  };
});
export const builtin = {
  id: "demo",
  kind: "mcp" as const,
  name: "Demo Echo & Math Tools",
  category: "Built-in",
  icon: "calculator",
  transport: "http",
  source: "local://demo",
  auth: "none",
  required_fields: [],
  tools: echoTools,
};
export const defaults = {
  vmcp: "default-team",
  display: "Default Team vMCP",
  policy: "default-engineering",
  policyName: "Default Engineering LLM Policy",
};
