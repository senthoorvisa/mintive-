import Link from "next/link";
import { ArrowUpRight, Activity, Layers, Network } from "lucide-react";
import { RequestFlow } from "@/components/charts/request-flow";

export function WorkspacePreview() {
  return (
    <div className="hero-preview">
      <div className="preview-bar">
        <span className="window-dots" aria-hidden="true">
          ● ● ●
        </span>
        <span>Tracefold workspace</span>
        <Link href="/app" aria-label="Open workspace">
          <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="preview-canvas">
        <RequestFlow />
        <div className="preview-tiles">
          <Link href="/app/mcp">
            <Network />
            Tool access
          </Link>
          <Link href="/app/monitor">
            <Activity />
            Observability
          </Link>
          <Link href="/app/llm">
            <Layers />
            Model usage
          </Link>
        </div>
      </div>
    </div>
  );
}
