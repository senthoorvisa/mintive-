import type { WorkspaceModule } from "@/types/navigation";

export const identitiesModule: WorkspaceModule = {
  key: "identities",
  title: "Agent Identities",
  publicPath: "/agent-identities",
  category: "Machine identity",
  description:
    "Give each agent a distinct identity and a clearly defined scope.",
  children: [],
};
