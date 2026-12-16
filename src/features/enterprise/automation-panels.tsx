"use client";
import { useState } from "react";
import type { Ops } from "./operations-panels";
const actor = "river",
  slug = "release-guide",
  channel = "release",
  user = {
    oid: "00000000-0000-4000-8000-000000000001",
    upn: "river@example.test",
  };
export function AutomationPanel({ env, run }: Ops) {
  const { slack, teams, coworkers: c, virtual: v } = env;
  const [setup, setSetup] = useState("managed"),
    [outside, setOutside] = useState(true);
  const [, refresh] = useState(0);
  const [runError, setRunError] = useState("");
  function start(id: string) {
    setRunError("");
    // Keep Stop available while the simulated host is working.
    void slack
      .progress(actor, id, async (box) => {
        refresh((n) => n + 1);
        await new Promise((resolve) => setTimeout(resolve, 1600));
        await box.request("https://api.github.com", box.placeholders.DEMO);
        box.write(
          outside ? "docs/release.md" : "agent/release.md",
          "Demo review",
        );
      })
      .catch((error: Error) => setRunError(error.message))
      .finally(() => refresh((n) => n + 1));
    refresh((n) => n + 1);
  }
  const app = slack.apps().find((a) => a.slug === slug);
  const message = (kind: "mention" | "dm" | "reply" | "stop", id = "") =>
    run(async () => {
      const result = await slack.receive(
        slug,
        await slack.fixture(slug, {
          id: crypto.randomUUID(),
          kind,
          thread:
            kind === "dm"
              ? "dm-1"
              : slack.jobs().find((j) => j.id === id)?.channel === "direct"
                ? "dm-1"
                : "release-1",
          channel:
            kind === "dm"
              ? "direct"
              : (slack.jobs().find((j) => j.id === id)?.channel ?? channel),
          user: actor,
          run: id,
          text: "Review the demo release notes.",
        }),
      );
      return result.status;
    });
  return (
    <>
      <h3>Chat automation</h3>
      <p>
        Local simulation with fictional messages, encrypted fixtures and
        in-memory files. Run transcripts remain available in this session even
        with zero data retention enabled.
      </p>
      <article>
        <h4>Slack · Release guide</h4>
        {!app ? (
          <>
            <label>
              App setup
              <select value={setup} onChange={(e) => setSetup(e.target.value)}>
                <option value="managed">Managed</option>
                <option value="manual">Manual setup</option>
                <option value="takeover">
                  Turn on Slack agent mode (irreversible this session)
                </option>
              </select>
            </label>
            <button
              onClick={() =>
                run(async () => {
                  slack.connect(actor, "demo");
                  if (!c.list().some((w) => w.config.slug === slug))
                    c.create(actor, {
                      slug,
                      repo: "sample/releases",
                      triggers: ["manual", "slack", "pr_review_comment"],
                      modes: ["mentioned_threads"],
                      secrets: { DEMO: "{{secrets.DEMO}}" },
                    });
                  await c.secret(actor, slug, "DEMO");
                  slack.map(actor, actor, actor, []);
                  slack.channel(actor, channel, []);
                  await slack.provision(actor, slug, {
                    path: setup,
                    name: "Release guide",
                    avatar: "R",
                    existing:
                      setup === "takeover" ? "demo-existing" : undefined,
                  });
                  return "Dedicated app ready.";
                })
              }
            >
              Set up demo app
            </button>
          </>
        ) : (
          <>
            <p>
              {app.name} · {app.path} · Ambient mode on
            </p>
            <details>
              <summary>App manifest</summary>
              <pre>{JSON.stringify(app.manifest, null, 2)}</pre>
            </details>
            <button onClick={() => message("mention")}>Send mention</button>
            <button onClick={() => message("reply")}>Thread reply</button>
            <button onClick={() => message("dm")}>Direct message</button>
            <label>
              <input
                type="checkbox"
                checked={outside}
                onChange={(e) => setOutside(e.target.checked)}
              />
              Edit outside agent directory
            </label>
            {runError && <p role="alert">{runError}</p>}
            {slack.jobs().map((j) => {
              const r = c.runs().find((r) => r.id === j.id)!;
              return (
                <div key={j.id}>
                  <p>
                    {j.updates.join(" → ")} · {r.status}
                  </p>
                  {r.status === "queued" && (
                    <button onClick={() => start(j.id)}>Run sandbox</button>
                  )}
                  {["queued", "running"].includes(r.status) && (
                    <button onClick={() => message("stop", j.id)}>Stop</button>
                  )}
                </div>
              );
            })}
            {c
              .pulls()
              .filter((p) => p.slug === slug)
              .map((p) => (
                <div key={p.id}>
                  <p>
                    Simulated pull request · {Object.keys(p.changes).join(", ")}
                  </p>
                  <button
                    onClick={() =>
                      run(() => {
                        c.review(actor, p.id, "Please revise the summary.");
                        return "Review queued in Coworker studio.";
                      })
                    }
                  >
                    Queue review comment
                  </button>
                </div>
              ))}
            {Array.from(
              c.list().find((w) => w.config.slug === slug)?.files ?? [],
            )
              .filter(([path]) => path.includes("/transcripts/"))
              .map(([path, value]) => (
                <details key={path}>
                  <summary>Run transcript · {path.slice(-41, -33)}</summary>
                  <pre>{value}</pre>
                </details>
              ))}
          </>
        )}
      </article>
      <article>
        <h4>Teams · Shared channel</h4>
        <p>
          Simulate B2B Direct Connect and verify River against a fictional Entra
          tenant.
        </p>
        {!teams.configured() ? (
          <button
            onClick={() =>
              run(async () => {
                teams.configure(actor, {
                  tenant: crypto.randomUUID(),
                  channel,
                  team: "Demo",
                  directConnect: true,
                });
                teams.verifyMember(actor, actor, user);
                return "Shared channel ready.";
              })
            }
          >
            Join demo channel
          </button>
        ) : (
          <>
            <button
              onClick={() =>
                run(async () => {
                  if (!v.store(actor).some((b) => b.slug === "release-review"))
                    v.create("release-review", "Release review", "Demo", actor);
                  await v.approvals.request(
                    "release-review",
                    "demo",
                    "review",
                    {},
                    "morgan",
                  );
                  return "Card delivered.";
                })
              }
            >
              Send approval card
            </button>
            {teams.feed().alerts.map((a, i) => (
              <p key={i}>
                {a.type} · {"connector" in a ? a.connector : a.id}
              </p>
            ))}
            {teams.feed().approvals.map((card) => (
              <div key={card.actions[0].data.id}>
                <p>{card.body[0].text}</p>
                {card.actions.map((a) => (
                  <button
                    key={a.title}
                    onClick={() =>
                      run(async () => {
                        await teams.click(await teams.fixture(user), a.data);
                        return "Decision recorded.";
                      })
                    }
                  >
                    {a.title}
                  </button>
                ))}
              </div>
            ))}
          </>
        )}
      </article>
    </>
  );
}
export function AdminPanel({ env, run }: Ops) {
  const [manifest, setManifest] = useState(
      "resources:\n  - kind: connectors\n    id: reports\n    spec:\n      name: Reports\n      secretRef: vault://reports",
    ),
    [key, setKey] = useState<ReturnType<typeof env.admin.issue>>(),
    [diff, setDiff] = useState(""),
    [preview, setPreview] = useState<{
      diff: unknown;
      confirmation_token: string;
    }>();
  const m = env.adminMcp,
    api = env.admin;
  const reconcile = (action: string) =>
    run(() => {
      const changes = api.request(
        key!.value,
        "POST",
        "/v1/admin/gitops/" + action,
        manifest,
      );
      setDiff(JSON.stringify(changes, null, 2));
      return action === "plan" ? "Plan ready." : "Configuration applied.";
    });
  const tune = (confirm: boolean) =>
    run(async () => {
      const caller = await m.login(actor);
      const connector =
        env.virtual.connectorIds()[0] ??
        (await m.call(caller, "install_catalog_connector", {
          name: "Salesforce",
        }));
      const response = await m.call(caller, "set_mint_guard_override", {
        connector,
        direction: "Request",
        mode: "monitoring",
        preview: !confirm,
        confirmation_token: confirm ? preview?.confirmation_token : undefined,
      });
      setPreview(confirm ? undefined : (response as typeof preview));
      return confirm
        ? "Override confirmed and audited."
        : "Review the change within 60 seconds.";
    });
  return (
    <>
      <h3>Admin tools</h3>
      <article>
        <h4>Configuration as code</h4>
        <p>
          Simulate connector management with a scoped demo key. Use only
          fictional vault names or provider paths. The configuration registry is
          separate from running connectors.
        </p>
        {!key ? (
          <button
            onClick={() =>
              run(() => {
                setKey(api.issue(actor, ["org:connectors:manage"]));
                return "Connector scope issued.";
              })
            }
          >
            Issue demo key
          </button>
        ) : (
          <>
            <label>
              YAML or JSON manifest
              <textarea
                rows={8}
                value={manifest}
                onChange={(e) => {
                  setManifest(e.target.value);
                  setDiff("");
                }}
              />
            </label>
            <button onClick={() => reconcile("plan")}>Plan</button>
            <button onClick={() => reconcile("apply")}>Apply</button>
            <button
              onClick={() =>
                run(() => {
                  api.request(key.value, "DELETE", "/v1/admin/keys/" + key.id);
                  setKey(undefined);
                  return "Demo key revoked.";
                })
              }
            >
              Revoke demo key
            </button>
            {diff && <pre>{diff}</pre>}
          </>
        )}
      </article>
      <article>
        <h4>Admin MCP · Patch Guard</h4>
        <p>
          Preview request monitoring on the first connector. If needed, this
          creates a simulated catalog connector visible to administrators.
        </p>
        <button onClick={() => tune(false)}>Preview override</button>
        {preview && (
          <>
            <pre>{JSON.stringify(preview.diff, null, 2)}</pre>
            <button onClick={() => tune(true)}>Confirm override</button>
            <button onClick={() => setPreview(undefined)}>Dismiss</button>
          </>
        )}
      </article>
    </>
  );
}
