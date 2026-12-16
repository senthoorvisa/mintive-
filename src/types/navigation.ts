export type ModuleKey =
  | "mcp"
  | "llm"
  | "monitor"
  | "identities"
  | "agents"
  | "patch-guard"
  | "integrations";

export interface WorkspaceModule {
  key: ModuleKey;
  title: string;
  publicPath: string;
  category: string;
  description: string;
  children: readonly { slug: string; title: string; description: string }[];
}

export interface RouteEntry {
  path: string;
  title: string;
  description: string;
  module?: WorkspaceModule;
}
