import { Brand } from "@/components/brand";
import { HardDrive } from "lucide-react";
import { WorkspaceNavigation } from "./navigation";
import { TopBar } from "./topbar";

export function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Brand />
      </div>
      <WorkspaceNavigation />
      <div className="sidebar-status">
        <HardDrive size={15} />
        Local workspace
      </div>
    </aside>
  );
}
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="tf-scope workspace-shell">
      <Sidebar />
      <div className="workspace-body">
        <TopBar />
        <main className="workspace-main" id="main">
          {children}
        </main>
      </div>
    </div>
  );
}
