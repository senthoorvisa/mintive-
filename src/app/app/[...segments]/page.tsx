import Link from "next/link";
import { ControlPlane } from "@/features/enterprise/control-plane";
import { notFound } from "next/navigation";
import { appRoutes } from "@/lib/routes";
import { ModulePreview } from "@/components/workspace/module-preview";
import { AppearanceSettings } from "@/components/workspace/appearance-settings";

export const dynamicParams = false;
export function generateStaticParams() {
  return appRoutes
    .filter((r) => r.path !== "/app")
    .map((r) => ({ segments: r.path.slice(5).split("/") }));
}
type Props = { params: Promise<{ segments: string[] }> };
async function getEntry(props: Props) {
  const { segments } = await props.params;
  return (
    appRoutes.find((r) => r.path === "/app/" + segments.join("/")) ?? notFound()
  );
}
export async function generateMetadata(props: Props) {
  const r = await getEntry(props);
  return {
    title:
      r.module && r.module.title !== r.title
        ? r.title + " Â· " + r.module.title
        : r.title,
  };
}

export default async function WorkspacePage(props: Props) {
  const entry = await getEntry(props);
  if (entry.path === "/app/settings")
    return (
      <>
        <div className="page-intro">
          <span className="eyebrow">
            <i />
            Workspace preferences
          </span>
          <h1>Settings</h1>
          <p>{entry.description}</p>
        </div>
        <AppearanceSettings />
        <ControlPlane />
      </>
    );
  if (entry.path.startsWith("/app/mcp"))
    return (
      <>
        <ModulePreview entry={entry} />
        <section className="enterprise ui-panel">
          <h2>Enterprise MCP demo</h2>
          <p>
            <Link href="/app/settings#hosted">Manage hosted revisions</Link> ·{" "}
            <Link href="/app/settings#store">Open virtual MCP store</Link>
          </p>
        </section>
      </>
    );
  const lab =
    entry.path === "/app/llm/usage" ||
    entry.path === "/app/monitor/sessions" ||
    entry.path === "/app/monitor/activity"
      ? ["activity", "Explore signed activity"]
      : entry.path.startsWith("/app/llm")
        ? ["inference", "Open inference gateway"]
        : entry.path === "/app/monitor"
          ? ["hooks", "Preview monitor hooks"]
          : ["/app/agents", "/app/agents/runs"].includes(entry.path)
            ? ["coworkers", "Open coworker studio"]
            : entry.path === "/app/identities"
              ? ["workloads", "Manage workload identities"]
              : entry.path === "/app/agents/skills"
                ? ["skills", "Open skills library"]
                : entry.path.startsWith("/app/patch-guard")
                  ? ["guard", "Open screening and triage"]
                  : entry.path === "/app/monitor/rules"
                    ? ["policies", "Open gateway policy lab"]
                    : null;
  return (
    <>
      <ModulePreview entry={entry} />
      {lab && (
        <section className="enterprise ui-panel">
          <Link href={"/app/settings#" + lab[0]}>{lab[1]}</Link>
        </section>
      )}
    </>
  );
}
