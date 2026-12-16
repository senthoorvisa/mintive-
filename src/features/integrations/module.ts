import type { WorkspaceModule } from "@/types/navigation";

export const integrationsModule: WorkspaceModule = {
  key: "integrations",
  title: "Integrations",
  publicPath: "/integrations",
  category: "Connections",
  description:
    "Explore the adapter directory for simulated workspace connections.",
  children: [],
};
