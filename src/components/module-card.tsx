import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ModuleIcon } from "@/components/module-icon";
import type { WorkspaceModule } from "@/types/navigation";

export function ModuleCard({
  module,
  workspace = false,
}: {
  module: WorkspaceModule;
  workspace?: boolean;
}) {
  return (
    <Link
      href={workspace ? `/app/${module.key}` : module.publicPath}
      className="module-card"
    >
      <div className="card-top">
        <span className="module-glyph">
          <ModuleIcon name={module.key} size={23} />
        </span>
        <ArrowUpRight className="card-arrow" size={17} />
      </div>
      <span className="card-category">{module.category}</span>
      <h3>{module.title}</h3>
      <p>{module.description}</p>
    </Link>
  );
}
