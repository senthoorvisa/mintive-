import type { WorkspaceModule } from "@/types/navigation";

export const monitorModule: WorkspaceModule = {
  key: "monitor",
  title: "Agent Monitor",
  publicPath: "/agent-monitor",
  category: "Observability",
  description:
    "Follow agent activity across tool calls, sessions, and rule decisions.",
  children: [
    {
      slug: "activity",
      title: "Live Activity",
      description: "Preview the structure of a simulated activity stream.",
    },
    {
      slug: "sessions",
      title: "Sessions",
      description: "Follow related events within a synthetic session.",
    },
    {
      slug: "rules",
      title: "Rules",
      description: "Explore the rules behind example activity findings.",
    },
  ],
};
