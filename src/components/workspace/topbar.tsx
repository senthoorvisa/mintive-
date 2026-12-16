"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, PanelLeft } from "lucide-react";
import { appRoutes } from "@/lib/routes";
import { DemoBadge } from "@/components/security/demo-badge";
import { Drawer } from "@/components/ui/overlays";
import { useState } from "react";
import { Menu } from "lucide-react";
import { GlobalSearch } from "./global-search";
import { WorkspaceNavigation } from "./navigation";

export function TopBar() {
  const [open, setOpen] = useState(false);
  const path = usePathname(),
    entry = appRoutes.find((r) => r.path === path);
  return (
    <header className="workspace-topbar">
      <div className="crumbs">
        <Drawer
          title="Navigation"
          open={open}
          onOpenChange={setOpen}
          trigger={
            <button
              className="mobile-trigger icon-button"
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
          }
        >
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("a")) setOpen(false);
            }}
          >
            <WorkspaceNavigation />
          </div>
        </Drawer>
        <PanelLeft size={15} className="desktop-panel-icon" />
        <Link href="/app">Workspace</Link>
        <ChevronRight size={13} />
        {entry?.module && entry.title !== entry.module.title && (
          <>
            <Link href={`/app/${entry.module.key}`}>{entry.module.title}</Link>
            <ChevronRight size={13} />
          </>
        )}
        <span>{entry?.title}</span>
      </div>
      <GlobalSearch />
      <DemoBadge />
    </header>
  );
}
