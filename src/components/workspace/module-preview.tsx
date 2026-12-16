import { CatalogWorkspace } from "@/features/enterprise/catalog-workspace";
import { Tabs } from "@/components/ui/controls";
import { PageHeader } from "@/components/ui/surfaces";
import Link from "next/link";
import { ArrowRight, Layers2 } from "lucide-react";
import type { RouteEntry } from "@/types/navigation";

export function ModulePreview({ entry }: { entry: RouteEntry }) {
  const mod = entry.module!;
  const base = `/app/${mod.key}`;
  return (
    <>
      <PageHeader
        category={mod.category}
        title={entry.title}
        description={entry.description}
      />
      {mod.children.length > 0 && (
        <Tabs
          label={mod.title + " pages"}
          current={entry.path}
          items={[
            { href: base, title: "Overview" },
            ...mod.children.map((c) => ({
              href: base + "/" + c.slug,
              title: c.title,
            })),
          ]}
        />
      )}
      <CatalogWorkspace key={entry.path} path={entry.path} />
      <Link className="workspace-back" href="/app">
        <Layers2 size={16} />
        All workspace modules <ArrowRight size={14} />
      </Link>
    </>
  );
}
