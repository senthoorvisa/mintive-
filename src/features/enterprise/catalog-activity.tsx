"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { StatusBadge, MetricCard } from "@/components/ui/surfaces";
import {
  action,
  call,
  Approval,
  toggle,
  type Controls,
  type Snapshot,
} from "./catalog-client";
import { Setup } from "./catalog-llm";
const harnesses: Record<string, string> = {
  "claude-agent-sdk": "Claude Agent SDK",
  "codex-cli": "OpenAI Codex",
  "cursor-agent": "Cursor Agent",
  "custom-mcp-agent": "Custom MCP Agent",
};
type Agent = Snapshot["agents"][number];
function Runner({ agent: a, data, act }: Controls & { agent: Agent }) {
  const [prompt, set] = useState("Review the sample release."),
    [log, show] = useState(""),
    [trigger, choose] = useState("Manual"),
    [pending, ask] = useState(""),
    [approved, allow] = useState("");
  const base = "agents/" + a.id;
  return (
    <article>
      <header>
        <strong>{a.name}</strong>
        <StatusBadge tone="info">{a.kind}</StatusBadge>
      </header>
      <p>
        {harnesses[a.harness]} · {a.model} · {a.effort} ·{" "}
        {a.allowed_tools?.length} tools
      </p>
      <p>
        {a.skills
          .map(
            (s) => s + " · " + (a.pins[s] ? "v" + a.pins[s] : "follow latest"),
          )
          .join(", ")}
      </p>
      <label>
        Test prompt
        <input
          value={prompt}
          onChange={(e) => {
            set(e.target.value);
            allow("");
            ask("");
          }}
        />
      </label>
      <label>
        Simulated trigger
        <select value={trigger} onChange={(e) => choose(e.target.value)}>
          <option>Manual</option>
          {a.triggers.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      {data.bundle.approval &&
      a.allowed_tools?.includes("demo__echo") &&
      !approved ? (
        <button
          disabled={!!pending}
          onClick={() =>
            act(async () => {
              ask((await call(base + "/approval", { prompt })).id);
              return "Agent approval requested.";
            })
          }
        >
          Request approval
        </button>
      ) : (
        <button
          onClick={() =>
            act(async () => {
              show("");
              allow("");
              const result = await call(
                base + "/test-run",
                { prompt, trigger, approval: approved, stream: true },
                show,
              );
              return result.reply + " · $" + result.cost_usd;
            })
          }
        >
          Run Test Prompt
        </button>
      )}
      {pending && (
        <Approval
          id={pending}
          act={act}
          done={(ok) => {
            allow(ok ? pending : "");
            ask("");
          }}
        />
      )}
      <pre aria-live="polite">{log}</pre>
      <Link href="/app/monitor/activity">View activity</Link>
    </article>
  );
}
export function Agents({ kind, ...props }: Controls & { kind: string }) {
  const { data, act } = props,
    models = data.models.filter(
      (m) =>
        data.enabled.includes(m.id) && data.policies[0].models.includes(m.id),
    );
  const [model, select] = useState(""),
    [name, rename] = useState(
      kind === "coworker" ? "Review assistant" : "Engineering identity",
    ),
    [harness, set] = useState("codex-cli"),
    [effort, choose] = useState(""),
    [tools, permit] = useState(["demo__echo"]),
    [skills, pick] = useState(["code-reviewer"]),
    [pinned, pin] = useState<string[]>([]),
    [triggers, enable] = useState<string[]>([]),
    [vmcp, bundle] = useState(data.vmcps[0].id);
  const selected = models.find((m) => m.id === model) ?? models[0],
    b = data.vmcps.find((b) => b.id === vmcp)!;
  return (
    <>
      <h3>
        {kind === "coworker"
          ? "Create coworker agent"
          : "Create agent identity"}
      </h3>
      <p>
        Local test harness · No external installation. The sample run uses Echo
        when permitted.
      </p>
      <label>
        Name
        <input value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      <label>
        Agent harness
        <select value={harness} onChange={(e) => set(e.target.value)}>
          {data.harnesses.map((h) => (
            <option key={h} value={h}>
              {harnesses[h]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Agent model
        <select
          value={selected?.id ?? ""}
          onChange={(e) => select(e.target.value)}
        >
          {models.map((m) => (
            <option key={m.id}>{m.id}</option>
          ))}
        </select>
      </label>
      <label>
        Thinking effort
        <select value={effort} onChange={(e) => choose(e.target.value)}>
          <option value="">Recommended · {selected?.effort}</option>
          {data.efforts.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
      </label>
      <label>
        Virtual MCP
        <select
          value={vmcp}
          onChange={(e) => {
            bundle(e.target.value);
            permit([]);
          }}
        >
          {data.vmcps.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <h3>Tool allowlist</h3>
      {b.tools.map((t) => (
        <label key={t.name}>
          <input
            type="checkbox"
            checked={tools.includes(t.name)}
            onChange={() => permit(toggle(tools, t.name))}
          />
          {t.name}
        </label>
      ))}
      <h3>Skill attachments</h3>
      {data.versions.map((s) => (
        <div key={s.name}>
          <label>
            <input
              type="checkbox"
              checked={skills.includes(s.name)}
              onChange={() => pick(toggle(skills, s.name))}
            />
            {s.name}
          </label>
          {skills.includes(s.name) && (
            <select
              aria-label={s.name + " version"}
              value={pinned.includes(s.name) ? "pinned" : "follow_latest"}
              onChange={() => pin(toggle(pinned, s.name))}
            >
              <option value="follow_latest">Follow latest</option>
              <option value="pinned">Pin v{s.version}</option>
            </select>
          )}
        </div>
      ))}
      <h3>Triggers</h3>
      {["Slack", "GitHub"].map((t) => (
        <label key={t}>
          <input
            type="checkbox"
            checked={triggers.includes(t)}
            onChange={() => enable(toggle(triggers, t))}
          />
          {t}
        </label>
      ))}
      <div>
        <button
          disabled={!selected}
          onClick={() =>
            act(async () => {
              const pins = Object.fromEntries(
                data.versions
                  .filter(
                    (s) => skills.includes(s.name) && pinned.includes(s.name),
                  )
                  .map((s) => [s.name, s.version]),
              );
              await call("agents/quick-create", {
                name,
                kind,
                model: selected.id,
                harness,
                effort: effort || undefined,
                skills,
                pins,
                vmcp,
                allowed_tools: b.tools
                  .filter((t) => tools.includes(t.name))
                  .map((t) => t.name),
                triggers,
              });
              return name + " created.";
            })
          }
        >
          Create {kind === "identity" ? "identity" : "agent"}
        </button>
      </div>
      {!selected && (
        <Link href="/app/llm/policies">Enable an engineering model</Link>
      )}
      {data.agents
        .filter((a) => a.kind === kind)
        .map((a) => (
          <Runner key={a.id} agent={a} {...props} />
        ))}
    </>
  );
}
function Rules({ act, data }: Controls) {
  const [keyword, edit] = useState("demo-marker"),
    [effect, set] = useState("flag");
  return (
    <>
      <h3>Custom rules</h3>
      <label>
        Match keyword
        <input value={keyword} onChange={(e) => edit(e.target.value)} />
      </label>
      <label>
        Action
        <select value={effect} onChange={(e) => set(e.target.value)}>
          {["flag", "block", "mask", "allow"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <button
        disabled={!keyword.trim()}
        onClick={() =>
          act(async () => {
            await action("rule", {
              id: "rule-" + crypto.randomUUID().slice(0, 8),
              action: effect,
              scope: "org",
              phase: "Pre",
              keyword,
            });
            return "Pre-tool rule saved for this session.";
          })
        }
      >
        Save rule
      </button>
      {data.rules.map((r) => (
        <p key={r.id}>
          {r.keyword} · {r.action}
        </p>
      ))}
    </>
  );
}
export function Guard({ data, act }: Controls) {
  const [mode, set] = useState<string>(data.guard);
  return (
    <>
      <p>Simulated findings only. No production protection.</p>
      <label>
        Mode
        <select value={mode} onChange={(e) => set(e.target.value)}>
          <option>off</option>
          <option>monitoring</option>
          <option>enforcing</option>
        </select>
      </label>
      <button
        onClick={() =>
          act(
            async () =>
              "Sample judgment · " +
              (await action("screen", { mode })).decision,
          )
        }
      >
        Screen sample
      </button>
      <h3>
        Review queue · {data.findings.filter((f) => f.status === "open").length}{" "}
        open
      </h3>
      {data.findings.map((f) => (
        <article key={f.id}>
          {f.category} · {f.decision} · {f.status}
          {f.status === "open" &&
            ["benign", "malicious"].map((status) => (
              <button
                key={status}
                onClick={() =>
                  act(async () => {
                    await action("triage", { id: f.id, status });
                    return "Finding reviewed.";
                  })
                }
              >
                Mark {status}
              </button>
            ))}
        </article>
      ))}
      <Rules data={data} act={act} />
    </>
  );
}
function Evidence({ id }: { id: string }) {
  const [text, set] = useState("");
  useEffect(() => {
    let current = true;
    action("record", { id })
      .then((r) => {
        if (current) set(JSON.stringify(r, null, 2));
      })
      .catch(() => {
        if (current) set("Signed record unavailable in this session.");
      });
    return () => {
      current = false;
    };
  }, [id]);
  return (
    <article>
      <h3>Signed audit record</h3>
      <pre className="text-xs">{text}</pre>
    </article>
  );
}
export function Activity({ path, ...props }: Controls & { path: string }) {
  const { data } = props,
    [record, set] = useState(""),
    [query, search] = useState("");
  useEffect(() => {
    function update() {
      set(location.hash.slice(1));
    }
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const spend = path.endsWith("/usage"),
    mcp = path.startsWith("/app/mcp"),
    runs = path.endsWith("/runs");
  const rows = data.events.filter(
    (r) =>
      (spend
        ? r.event === "llm.inference"
        : mcp
          ? r.event.startsWith("tool.") || r.event === "MCP tool call"
          : runs
            ? r.actor.startsWith("agent:")
            : true) &&
      JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
  );
  const sum = (field: string) =>
    rows.reduce((n, r) => n + Number(r.meta[field] ?? 0), 0);
  const groups = Array.from(
    new Set(rows.map((r) => r.meta.session).filter(Boolean)),
  );
  return (
    <>
      {!mcp && !spend && <Setup {...props} hooks />}
      <p>
        Session activity · Simulated usage from the latest 300 signed records
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Sessions" value={String(groups.length)} />
        <MetricCard
          label={mcp ? "Tool calls" : "Tokens"}
          value={String(
            mcp
              ? rows.filter((r) => r.event === "MCP tool call").length
              : sum("input_tokens") +
                  sum("output_tokens") +
                  sum("reportedTokens"),
          )}
        />
        <MetricCard
          label={mcp ? "Rejected" : "LLM Gateway Spend"}
          value={
            mcp
              ? String(
                  rows.filter((r) => r.event === "tool.test.rejected").length,
                )
              : "$" + (sum("cost") / 1e6).toFixed(6)
          }
        />
      </div>
      {path.endsWith("/rules") && <Rules {...props} />}
      {record && <Evidence key={record} id={record} />}
      <h3>Unified Activity Log</h3>
      <label>
        Filter events
        <input
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {path.endsWith("/sessions") &&
        groups.map((s) => (
          <button key={String(s)} onClick={() => search(String(s))}>
            {String(s).slice(0, 8)} ·{" "}
            {rows.filter((r) => r.meta.session === s).length} events
          </button>
        ))}
      {!rows.length && (
        <p>
          {query ? (
            "No matching events."
          ) : (
            <Link href={spend ? "/app/llm" : mcp ? "/app/mcp" : "/app/agents"}>
              Run a local test to generate activity
            </Link>
          )}
        </p>
      )}
      {rows.map((r) => (
        <article key={r.id}>
          <header>
            <strong>{r.event}</strong>
            <button
              onClick={() => {
                location.hash = r.id;
                set(r.id);
                window.scrollTo(0, 0);
              }}
            >
              View signature
            </button>
          </header>
          <p>
            {new Date(r.time).toLocaleString()} · {r.actor} ·{" "}
            {String(r.meta.hook ?? r.meta.model ?? r.meta.tool ?? "demo")} ·{" "}
            {String(r.meta.outcome ?? "recorded")}
          </p>
          {r.event === "llm.inference" && (
            <p>
              {String(r.meta.input_tokens ?? 0)} input ·{" "}
              {String(r.meta.output_tokens ?? 0)} output · $
              {Number(r.meta.cost ?? 0) / 1e6}
            </p>
          )}
        </article>
      ))}
    </>
  );
}
