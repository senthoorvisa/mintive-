import type { WorkspaceModule } from "@/types/navigation";

export const agentsModule: WorkspaceModule = {
  key: "agents",
  title: "Coworker Agents",
  publicPath: "/coworker-agents",
  category: "Agent operations",
  description:
    "Connect a worker’s capabilities with its skills and run history.",
  children: [
    {
      slug: "skills",
      title: "Skills",
      description: "Explore reusable capabilities for fictional workers.",
    },
    {
      slug: "runs",
      title: "Runs",
      description: "Review the structure of a simulated execution history.",
    },
  ],
};
