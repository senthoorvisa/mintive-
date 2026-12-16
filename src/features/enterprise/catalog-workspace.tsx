"use client";
import { useState, useEffect } from "react";
import { DataCard, SectionHeader } from "@/components/ui/surfaces";
import { call, Feedback, type Snapshot } from "./catalog-client";
import { Marketplace, SkillTools } from "./catalog-market";
import { LLM } from "./catalog-llm";
import { MCP } from "./catalog-mcp";
import { Agents, Activity, Guard } from "./catalog-activity";
import "./enterprise.css";
export function DashboardBootstrap() {
  useEffect(() => {
    void call("catalog").catch(() => undefined);
  }, []);
  return null;
}
export function CatalogWorkspace({ path }: { path: string }) {
  const [data, setData] = useState<Snapshot>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let mounted = true;
    const load = () =>
      call("catalog")
        .then((d) => {
          if (mounted) setData(d);
        })
        .catch(() => {
          if (mounted) setMessage("Unable to load local catalog.");
        });
    void load();
    const timer =
      path.startsWith("/app/monitor") ||
      path.endsWith("/activity") ||
      path.endsWith("/usage") ||
      path.endsWith("/runs")
        ? setInterval(load, 2500)
        : undefined;
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [path]);
  async function act(job: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await job());
      setData(await call("catalog"));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Demo failed.");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <DataCard>
        <p role="status">{message || "Loading local catalog…"}</p>
        {message && (
          <button
            onClick={() => {
              try {
                sessionStorage.removeItem("demo.catalog.org");
              } catch {}
              location.reload();
            }}
          >
            Retry with Atlas
          </button>
        )}
      </DataCard>
    );
  const props = { data, act };
  return (
    <Feedback.Provider value={{ message, busy }}>
      <DataCard className="enterprise">
        <fieldset disabled={busy}>
          <output role="status">{message}</output>
          <SectionHeader
            title={
              path.endsWith("/usage")
                ? "LLM Gateway Spend"
                : path.endsWith("/activity")
                  ? "Unified Activity Log"
                  : path.startsWith("/app/mcp")
                    ? data.vmcps[0].name
                    : path.startsWith("/app/llm")
                      ? data.policies[0].name
                      : path.startsWith("/app/monitor")
                        ? "Agent Monitor Usage"
                        : path === "/app/agents/skills"
                          ? "Plugin marketplace"
                          : path.includes("patch-guard")
                            ? "Patch Guard"
                            : path === "/app/integrations"
                              ? "Integration catalog"
                              : path === "/app/agents/runs"
                                ? "Run history"
                                : "Quick launch"
            }
            action={
              <label>
                Demo organization
                <select
                  value={data.org}
                  onChange={(e) => {
                    try {
                      sessionStorage.setItem(
                        "demo.catalog.org",
                        e.target.value,
                      );
                      location.reload();
                    } catch {
                      setMessage("Session storage is unavailable.");
                    }
                  }}
                >
                  {data.organizations.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            }
          />
          {path.startsWith("/app/monitor") ||
          path.endsWith("/activity") ||
          path.endsWith("/usage") ||
          path.endsWith("/runs") ? (
            <Activity {...props} path={path} />
          ) : path.startsWith("/app/mcp") ? (
            <MCP {...props} path={path} />
          ) : path.startsWith("/app/llm") ? (
            <LLM {...props} path={path} />
          ) : path.includes("patch-guard") ? (
            <Guard {...props} />
          ) : path === "/app/integrations" ? (
            <Marketplace act={act} filter="mcp" />
          ) : path.endsWith("/skills") ? (
            <>
              <SkillTools {...props} />
              <Marketplace act={act} filter="" />
            </>
          ) : (
            <Agents
              {...props}
              kind={path.endsWith("identities") ? "identity" : "coworker"}
            />
          )}
        </fieldset>
      </DataCard>
    </Feedback.Provider>
  );
}
