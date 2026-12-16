import type { WorkspaceModule } from "@/types/navigation";

export const llmModule: WorkspaceModule = {
  key: "llm",
  title: "LLM Gateway",
  publicPath: "/llm-gateway",
  category: "Model governance",
  description:
    "Map model access, provider choices, and usage across your agents.",
  children: [
    {
      slug: "policies",
      title: "Policies",
      description: "Explore model selection and budget policies.",
    },
    {
      slug: "providers",
      title: "Providers",
      description: "Browse fictional model-provider configurations.",
    },
    {
      slug: "usage",
      title: "Usage",
      description:
        "Explore how estimated cost and token use will be attributed.",
    },
  ],
};
