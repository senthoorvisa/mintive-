import {
  Activity,
  Blocks,
  Fingerprint,
  Layers3,
  Network,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import type { ModuleKey } from "@/types/navigation";

const icons = {
  mcp: Network,
  llm: Layers3,
  monitor: Activity,
  identities: Fingerprint,
  agents: Workflow,
  "patch-guard": ShieldCheck,
  integrations: Blocks,
};

export function ModuleIcon({
  name,
  size = 20,
}: {
  name: ModuleKey;
  size?: number;
}) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" size={size} strokeWidth={1.6} />;
}
