import { mcpModule } from "@/features/mcp/module";
import { llmModule } from "@/features/llm/module";
import { monitorModule } from "@/features/monitoring/module";
import { identitiesModule } from "@/features/identities/module";
import { agentsModule } from "@/features/agents/module";
import { patchGuardModule } from "@/features/patch-guard/module";
import { integrationsModule } from "@/features/integrations/module";
import type { RouteEntry, WorkspaceModule } from "@/types/navigation";

export const modules: readonly WorkspaceModule[] = [
  mcpModule,
  llmModule,
  monitorModule,
  identitiesModule,
  agentsModule,
  patchGuardModule,
  integrationsModule,
];

export const informationPages: RouteEntry[] = [
  {
    path: "/pricing",
    title: "Pricing",
    description:
      "The local demo is free to explore. Commercial plans have not been introduced.",
  },
  {
    path: "/resources",
    title: "Resources",
    description: "Find your way through the modules and the workspace guide.",
  },
  {
    path: "/docs",
    title: "Documentation",
    description:
      "Start with the local workspace, then explore the role of each governance module.",
  },
  {
    path: "/about",
    title: "About Tracefold",
    description:
      "Tracefold is a local demonstration of how agent identity, access decisions, and activity can fit together.",
  },
  {
    path: "/contact",
    title: "Contact",
    description:
      "Contact channels are reserved for a later release. Explore the local workspace to see the product in context.",
  },
];

export const publicRoutes: RouteEntry[] = [
  {
    path: "/",
    title: "Home",
    description: "A local AI-agent governance workspace.",
  },
  ...modules.map((module) => ({
    path: module.publicPath,
    title: module.title,
    description: module.description,
    module,
  })),
  ...informationPages,
];

export const appRoutes: RouteEntry[] = [
  {
    path: "/app",
    title: "Overview",
    description: "Explore the governance workspace and its sample activity.",
  },
  ...modules.flatMap((module) => {
    const path = `/app/${module.key}`;
    return [
      { path, title: module.title, description: module.description, module },
      ...module.children.map((child) => ({
        path: `${path}/${child.slug}`,
        title: child.title,
        description: child.description,
        module,
      })),
    ];
  }),
  {
    path: "/app/settings",
    title: "Settings",
    description: "Manage this browser’s workspace preferences.",
  },
];
