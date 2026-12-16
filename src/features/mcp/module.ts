import type { WorkspaceModule } from "@/types/navigation";

export const mcpModule: WorkspaceModule = {
  key: "mcp",
  title: "MCP Gateway",
  publicPath: "/mcp-gateway",
  category: "Tool access",
  description:
    "Organize tool servers, compose bundles, and trace access decisions.",
  children: [
    {
      slug: "registry",
      title: "Registry",
      description: "Browse the synthetic catalog of tool servers.",
    },
    {
      slug: "bundles",
      title: "Bundles",
      description: "Group related tools for a particular workflow.",
    },
    {
      slug: "activity",
      title: "Activity",
      description: "Inspect generated tool requests and their outcomes.",
    },
    {
      slug: "policies",
      title: "Policies",
      description: "Explore the shape of tool access and approval policies.",
    },
  ],
};
