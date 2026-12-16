import type { WorkspaceModule } from "@/types/navigation";

export const patchGuardModule: WorkspaceModule = {
  key: "patch-guard",
  title: "Patch Guard",
  publicPath: "/patch-guard",
  category: "Content review",
  description:
    "Review sample content findings and the policies that explain them.",
  children: [
    {
      slug: "review",
      title: "Review Queue",
      description: "Preview pre-labeled synthetic findings for human review.",
    },
    {
      slug: "rules",
      title: "Rules",
      description: "Explore the structure of custom demo review rules.",
    },
  ],
};
