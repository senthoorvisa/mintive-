"use client";

import { SidebarSection } from "./sidebar-items";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpLeft, LayoutDashboard, Settings2 } from "lucide-react";
import { modules } from "@/lib/routes";
import { ModuleIcon } from "@/components/module-icon";

export function WorkspaceNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace" className="workspace-nav">
      <span className="sidebar-label">Workspace</span>
      <Link
        className="side-link"
        aria-current={pathname === "/app" ? "page" : undefined}
        href="/app"
      >
        <LayoutDashboard size={17} />
        Overview
      </Link>
      {modules.map((m) => (
        <SidebarSection
          key={pathname + ":" + m.key}
          href={"/app/" + m.key}
          current={pathname}
          icon={<ModuleIcon name={m.key} size={17} />}
          title={m.title}
          items={m.children}
        />
      ))}
      <div className="sidebar-divider" />
      <Link
        className="side-link"
        href="/app/settings"
        aria-current={pathname === "/app/settings" ? "page" : undefined}
      >
        <Settings2 size={17} />
        Settings
      </Link>
      <Link className="side-link return-link" href="/">
        <ArrowUpLeft size={17} />
        Public site
      </Link>
    </nav>
  );
}
