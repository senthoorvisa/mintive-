"use client";
import { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { createSession } from "@/lib/repositories/enterprise-session";
export type { Environment } from "@/lib/repositories/enterprise-session";
import { featureNames, type Organization } from "@/lib/demo-data/organizations";
import { IdentityPanel, DirectoryPanel } from "./identity-panels";
import { AccessPanel, VaultPanel } from "./policy-panels";

import { ConnectorPanel, NetworkPanel } from "./gateway-panels";
import { AuditPanel } from "./audit-panel";
import { SubmissionWindow } from "./submission-window";
import { HostedPanel, BundlePanel } from "./runtime-panels";
import { Workloads } from "./workload-panel";
import { SkillsPanel } from "./skills-panel";
import { ScreeningPanel } from "./screening-panel";
import { PolicyLab } from "./policies-lab";
import {
  InferencePanel,
  MonitorPanel,
  ActivityPanel,
  CoworkerPanel,
} from "./operations-panels";
import { AutomationPanel, AdminPanel } from "./automation-panels";
import "./enterprise.css";

export type Actions = {
  org: Organization;
  all: Organization[];
  run: (action: () => string | Promise<string>, event?: string) => void;
};
const panels = [
  "Organization",
  "Identity",
  "Directory",
  "Access",
  "Vault",
  "Connectors",
  "Networks",
  "Audit and exports",
  "Hosted runtime",
  "Workloads",
  "Skills library",
  "Patch Guard",
  "Gateway policies",
  "Virtual MCP store",
  "LLM inference",
  "Monitor hooks",
  "Activity explorer",
  "Coworker studio",
  "Chat automation",
  "Admin tools",
] as const;
const subscribeHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};
export function ControlPlane() {
  const [session] = useState(() => createSession(true)),
    [tenant, setTenant] = useState(0),
    [selectedPanel, setPanel] = useState<(typeof panels)[number] | null>(null);
  const hash = useSyncExternalStore(
    subscribeHash,
    () => location.hash,
    () => "",
  );
  const panel =
    selectedPanel ??
    (hash === "#automation"
      ? "Chat automation"
      : hash === "#admin"
        ? "Admin tools"
        : hash === "#connectors"
          ? "Connectors"
          : hash === "#inference"
            ? "LLM inference"
            : hash === "#hooks"
              ? "Monitor hooks"
              : hash === "#activity"
                ? "Activity explorer"
                : hash === "#coworkers"
                  ? "Coworker studio"
                  : hash === "#workloads"
                    ? "Workloads"
                    : hash === "#skills"
                      ? "Skills library"
                      : hash === "#guard"
                        ? "Patch Guard"
                        : hash === "#policies"
                          ? "Gateway policies"
                          : hash === "#hosted"
                            ? "Hosted runtime"
                            : hash === "#store"
                              ? "Virtual MCP store"
                              : "Organization");
  const [newName, setNewName] = useState(""),
    [newRegion, setNewRegion] = useState<"US" | "EU">("US");
  const [, refresh] = useState(0);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    locked = useRef(false);
  const org = session.tenants[tenant],
    env = session.environments[tenant];
  useEffect(
    () => () => session.environments.forEach((e) => e.vault.dispose()),
    [session],
  );
  useEffect(() => {
    const timer = setInterval(() => {
      Promise.all(
        session.environments.map((e) => {
          e.coworkers.tick();
          e.gateway.pulse();
          return Promise.all([e.audit.tick(), e.virtual.approvals.purge()]);
        }),
      )
        .then(() => refresh((n) => n + 1))
        .catch(() => setMessage("Local export preview could not finish."));
    }, 3000);
    return () => clearInterval(timer);
  }, [session]);
  async function run(fn: () => string | Promise<string>, event?: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const result = await fn();
      if (org.members.find((m) => m.id === "morgan")?.status !== "active")
        env.vault.revokeMemberRecord();
      if (event) await env.audit.ingest(event, "river");
      setMessage(result);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Demo operation failed.");
    } finally {
      locked.current = false;
      refresh((n) => n + 1);
      setBusy(false);
    }
  }
  const props = { org, all: session.tenants, run };
  return (
    <>
      <SubmissionWindow environments={session.environments} />
      <section className="enterprise ui-data ui-panel" id="enterprise">
        <header>
          <div>
            <span className="eyebrow">Local simulation</span>
            <h2>Enterprise control plane</h2>
          </div>
          <label>
            Organization
            <select
              value={tenant}
              disabled={busy}
              onChange={(e) => {
                setTenant(Number(e.target.value));
                setMessage("");
              }}
            >
              {session.tenants.map((o, i) => (
                <option key={o.id} value={i}>
                  {o.id}
                </option>
              ))}
            </select>
          </label>
        </header>
        <p>
          Explore fictional tenant settings as a demo administrator. Changes
          last while this page is open.
        </p>
        <fieldset disabled={busy}>
          <nav aria-label="Control plane sections">
            {panels.map((p) => (
              <button
                key={p}
                aria-pressed={p === panel}
                onClick={() => {
                  setPanel(p);
                  setMessage("");
                }}
              >
                {p}
              </button>
            ))}
          </nav>
          <div key={org.id + panel}>
            {panel === "Organization" ? (
              <>
                <h3>Organization profile</h3>
                <details>
                  <summary>Create a demo organization</summary>
                  <label>
                    Name
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </label>
                  <label>
                    New tenant region
                    <select
                      value={newRegion}
                      onChange={(e) =>
                        setNewRegion(e.target.value === "EU" ? "EU" : "US")
                      }
                    >
                      <option>US</option>
                      <option>EU</option>
                    </select>
                  </label>
                  <button
                    onClick={() =>
                      run(async () => {
                        const response = await fetch(
                          "/api/catalog/organizations",
                          {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              id: newName,
                              region: newRegion,
                            }),
                          },
                        );
                        if (!response.ok)
                          throw Error(
                            "Use a unique sample name and its original region.",
                          );
                        const id = session.add(newName, newRegion);
                        await session.environments[id].audit.ingest(
                          "Organization created",
                          "river",
                        );
                        setTenant(id);
                        setNewName("");
                        return "Organization created.";
                      })
                    }
                  >
                    Create organization
                  </button>
                </details>
                <label>
                  Residency tag
                  <select
                    value={org.region}
                    onChange={(e) =>
                      run(() => {
                        org.region = e.target.value === "EU" ? "EU" : "US";
                        return "Residency tag updated.";
                      }, "Residency tag updated")
                    }
                  >
                    <option>US</option>
                    <option>EU</option>
                  </select>
                </label>
                <p>
                  {org.plan} · {org.members.length} memberships
                </p>
                <div className="enterprise-flags">
                  {featureNames
                    .filter((name) => name !== "gateway_kill_switch_active")
                    .map((name) => (
                      <label key={name}>
                        <input
                          type="checkbox"
                          checked={org.features[name]}
                          onChange={(e) =>
                            run(() => {
                              if (
                                name === "mint_guard_enabled" &&
                                e.target.checked &&
                                env.virtual.governance.guard.mode() === "off"
                              )
                                env.virtual.governance.guard.setMode(
                                  "river",
                                  "monitoring",
                                );
                              org.features[name] = e.target.checked;
                              return "Feature setting updated.";
                            }, name + " updated")
                          }
                        />
                        {name.replaceAll("_", " ")}
                      </label>
                    ))}
                </div>
                <h3>Danger zone</h3>
                <label>
                  <input
                    type="checkbox"
                    checked={org.features.gateway_kill_switch_active}
                    onChange={(e) =>
                      run(() => {
                        env.virtual.kill("river", e.target.checked);
                        return "Gateway setting updated.";
                      }, "Gateway kill switch updated")
                    }
                  />
                  Pause all organization MCP calls
                </label>
              </>
            ) : panel === "LLM inference" ? (
              <InferencePanel env={env} org={org} run={run} />
            ) : panel === "Monitor hooks" ? (
              <MonitorPanel env={env} org={org} run={run} />
            ) : panel === "Activity explorer" ? (
              <ActivityPanel env={env} org={org} run={run} />
            ) : panel === "Chat automation" ? (
              <AutomationPanel env={env} org={org} run={run} />
            ) : panel === "Admin tools" ? (
              <AdminPanel env={env} org={org} run={run} />
            ) : panel === "Coworker studio" ? (
              <CoworkerPanel env={env} org={org} run={run} />
            ) : panel === "Workloads" ? (
              <Workloads env={env} run={run} />
            ) : panel === "Skills library" ? (
              <SkillsPanel env={env} run={run} />
            ) : panel === "Patch Guard" ? (
              <ScreeningPanel env={env} run={run} />
            ) : panel === "Gateway policies" ? (
              <PolicyLab env={env} run={run} />
            ) : panel === "Identity" ? (
              <IdentityPanel {...props} />
            ) : panel === "Directory" ? (
              <DirectoryPanel {...props} env={env} />
            ) : panel === "Access" ? (
              <AccessPanel {...props} />
            ) : panel === "Connectors" ? (
              <ConnectorPanel env={env} run={run} />
            ) : panel === "Hosted runtime" ? (
              <HostedPanel env={env} run={run} />
            ) : panel === "Virtual MCP store" ? (
              <BundlePanel env={env} run={run} />
            ) : panel === "Networks" ? (
              <NetworkPanel env={env} run={run} />
            ) : panel === "Audit and exports" ? (
              <AuditPanel env={env} org={org} run={run} />
            ) : (
              <VaultPanel
                env={env}
                run={run}
                memberActive={org.members.some(
                  (m) => m.id === "morgan" && m.status === "active",
                )}
              />
            )}
          </div>
        </fieldset>
        <output role="status">{message}</output>
      </section>
    </>
  );
}
