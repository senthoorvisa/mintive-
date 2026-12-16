import { AppShell } from "@/components/workspace/app-shell";
import "@/styles/client-foundation.css";
export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}
