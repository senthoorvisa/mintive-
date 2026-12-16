"use client";
import { useState } from "react";
import type { Ops } from "./operations-panels";
import { dimensions } from "@/lib/repositories/activity-explorer";
import { triggers } from "@/lib/repositories/coworker-demo";
export function ActivityPanel({ env }: Ops) {
  const [actor, setActor] = useState("river"),
    [filters, setFilters] = useState<
      Partial<Record<(typeof dimensions)[number], string>>
    >({}),
    [hours, setHours] = useState("24"),
    [group, setGroup] = useState<(typeof dimensions)[number]>("actor"),
    [trace, setTrace] = useState("");
  const filter = { ...filters, from: env.now() - Number(hours) * 3600000 },
    rows = env.explorer.query(actor, filter);
  return (
    <>
      <h3>Activity explorer</h3>
      <label>
        Reader
        <select value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="river">River</option>
          <option value="morgan">Morgan</option>
        </select>
      </label>
      <label>
        Time range
        <select value={hours} onChange={(e) => setHours(e.target.value)}>
          <option value="1">Last hour</option>
          <option value="24">Last day</option>
          <option value="720">Last 30 days</option>
        </select>
      </label>
      <details>
        <summary>Filter events</summary>
        {dimensions.map((k) => (
          <label key={k}>
            {k}
            <input
              value={filters[k] ?? ""}
              onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
            />
          </label>
        ))}
      </details>
      <p>{rows.length} visible events</p>
      {rows
        .slice(-30)
        .reverse()
        .map((r) => (
          <details key={r.id}>
            <summary>
              {r.event} · {r.actor} ·{" "}
              {new Date(r.time).toISOString().slice(11, 19)} UTC
            </summary>
            <pre>{JSON.stringify(r, null, 2)}</pre>
            {typeof r.metadata?.session === "string" && (
              <button onClick={() => setTrace(String(r.metadata?.session))}>
                Inspect session
              </button>
            )}
          </details>
        ))}
      {trace && (
        <article>
          <h4>Session · {trace}</h4>
          {env.explorer.trace(actor, trace).map((r) => (
            <p key={r.id}>
              {new Date(r.time).toISOString()} · {r.event}
            </p>
          ))}
        </article>
      )}
      <label>
        Group analytics by
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value as typeof group)}
        >
          {["actor", "group", "model", "provider", "harness", "policy"].map(
            (x) => (
              <option key={x}>{x}</option>
            ),
          )}
        </select>
      </label>
      <h3>LLM gateway spend</h3>
      <p>Estimated USD from successful gateway calls.</p>
      {env.explorer.aggregate(actor, "spend", group, filter).map((r) => (
        <article key={r.key}>
          <strong>{r.key}</strong>
          <p>
            {r.calls} calls · USD {(r.microcents / 1000000).toFixed(6)} ·{" "}
            {r.input} input / {r.output} output tokens · {r.cached} cached ·{" "}
            {r.reasoning} reasoning · {(r.latencyMs / r.calls).toFixed(2)} ms
            average latency · {(r.overheadMs / r.calls).toFixed(2)} ms gateway
            overhead
          </p>
        </article>
      ))}
      <details>
        <summary>Hourly usage by source</summary>
        {env.audit.hourly(actor).map((r) => (
          <p key={r.hour + r.actor + r.source}>
            {new Date(r.hour).toISOString()} · {r.actor} · {r.source} ·{" "}
            {r.calls} events · {r.tokens} tokens
          </p>
        ))}
      </details>
      <h3>Agent Monitor usage</h3>
      <p>Client-reported hook telemetry.</p>
      {env.explorer.aggregate(actor, "usage", group, filter).map((r) => (
        <p key={r.key}>
          {r.key} · {r.calls} hooks · {r.reportedTokens} reported tokens
        </p>
      ))}
    </>
  );
}
export function CoworkerPanel({ env, run }: Ops) {
  const c = env.coworkers,
    [config, setConfig] = useState(
      JSON.stringify(
        {
          slug: "release-desk",
          repo: "sample/release-notes",
          branch: "main",
          agent_dir: "agent",
          triggers: [...triggers],
        },
        null,
        2,
      ),
    ),
    [legacy, setLegacy] = useState(false),
    [linked, setLinked] = useState(""),
    [chosen, choose] = useState(""),
    [canWrite, setWrite] = useState(false),
    [trigger, setTrigger] = useState<(typeof triggers)[number]>("manual"),
    [prompt, setPrompt] = useState("Summarize sample changes."),
    [branch, setBranch] = useState("main"),
    [model, setModel] = useState<"text-small" | "text-large">("text-small"),
    [inputs, setInputs] = useState("{}"),
    [cron, setCron] = useState("*/15 * * * *"),
    [at, setAt] = useState("");
  const list = c.list(),
    w = list.find((x) => x.config.slug === chosen) ?? list[0],
    bundles = env.virtual.store("river");
  return (
    <>
      <h3>Coworker studio</h3>
      <p>
        Manage repository fixtures, inspect Git memory and process one queued
        run per branch.
      </p>
      <label>
        <input
          type="checkbox"
          checked={legacy}
          onChange={(e) => setLegacy(e.target.checked)}
        />
        Import legacy agent.yml
      </label>
      <label>
        {legacy ? "Legacy YAML" : "Managed configuration"}
        <textarea
          rows={8}
          value={config}
          onChange={(e) => setConfig(e.target.value)}
        />
      </label>
      {legacy && (
        <label>
          Linked virtual MCP
          <select
            value={linked || bundles[0]?.slug || ""}
            onChange={(e) => setLinked(e.target.value)}
          >
            {bundles.map((b) => (
              <option key={b.slug}>{b.slug}</option>
            ))}
          </select>
        </label>
      )}
      <button
        onClick={() =>
          run(() => {
            const slug = legacy
              ? c.importLegacy(
                  "river",
                  config,
                  linked || bundles[0]?.slug || "",
                )
              : c.create("river", JSON.parse(config));
            choose(slug);
            const saved = c.list().find((x) => x.config.slug === slug)!.config;
            setBranch(saved.branch);
            setModel(saved.model);
            setTrigger(saved.triggers[0] ?? "manual");
            return "Coworker created.";
          }, "Coworker created")
        }
      >
        Create coworker
      </button>
      {w && (
        <>
          <label>
            Coworker
            <select
              value={w.config.slug}
              onChange={(e) => choose(e.target.value)}
            >
              {list.map((w) => (
                <option key={w.config.slug}>{w.config.slug}</option>
              ))}
            </select>
          </label>
          <p>
            {w.legacy ? "Legacy agent" : "Platform managed"} · {w.config.repo} ·{" "}
            {w.config.harness} · {w.config.timeout}s timeout
          </p>
          {w.legacy ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={canWrite}
                  onChange={(e) => setWrite(e.target.checked)}
                />
                Simulate workflow write permission
              </label>
              <button
                onClick={() =>
                  run(() => {
                    c.upgrade("river", w.config.slug, canWrite);
                    return "Legacy configuration upgraded.";
                  }, "Coworker upgraded")
                }
              >
                Upgrade legacy agent
              </button>
            </>
          ) : (
            <>
              {w.bridge && (
                <details open={w.manualBridge}>
                  <summary>
                    {w.manualBridge
                      ? "Trigger bridge for manual commit"
                      : "Generated trigger bridge"}
                  </summary>
                  <pre>{w.bridge}</pre>
                </details>
              )}
              {Object.keys(w.config.secrets).map((n) => (
                <button
                  key={n}
                  onClick={() =>
                    run(async () => {
                      await c.secret("river", w.config.slug, n);
                      return "Synthetic secret sealed.";
                    }, "Coworker secret sealed")
                  }
                >
                  Seal fixture {n}
                </button>
              ))}
              <label>
                Trigger
                <select
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value as typeof trigger)}
                >
                  {triggers.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Branch
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                />
              </label>
              <label>
                Run prompt
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </label>
              <label>
                Model choice
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value as typeof model)}
                >
                  <option>text-small</option>
                  <option>text-large</option>
                </select>
              </label>
              <label>
                Dispatch inputs
                <input
                  value={inputs}
                  onChange={(e) => setInputs(e.target.value)}
                />
              </label>
              <button
                onClick={() =>
                  run(() => {
                    c.enqueue(
                      "river",
                      w.config.slug,
                      trigger,
                      branch,
                      prompt,
                      model,
                      JSON.parse(inputs),
                    );
                    return "Run queued.";
                  }, "Coworker run queued")
                }
              >
                Queue sample run
              </button>
              <button
                onClick={() =>
                  run(() => c.process("river", w.config.slug, branch))
                }
              >
                Process next run
              </button>
              <details>
                <summary>UTC schedules</summary>
                <label>
                  Recurring cron
                  <input
                    value={cron}
                    onChange={(e) => setCron(e.target.value)}
                  />
                </label>
                <label>
                  One-time ISO timestamp
                  <input
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                    placeholder="2026-12-15T10:00:00Z"
                  />
                </label>
                <button
                  onClick={() =>
                    run(() => {
                      c.schedule(
                        "river",
                        w.config.slug,
                        at ? "" : cron,
                        at ? Date.parse(at) : 0,
                      );
                      return "Schedule added.";
                    }, "Coworker schedule added")
                  }
                >
                  Add schedule
                </button>
                {c
                  .schedules()
                  .filter((s) => s.slug === w.config.slug)
                  .map((s) => (
                    <p key={s.id}>
                      {s.cron || new Date(s.at).toISOString()} ·{" "}
                      {s.done ? "Finished" : "Scheduled"}
                    </p>
                  ))}
              </details>
              {c
                .runs()
                .filter((r) => r.slug === w.config.slug)
                .map((r) => (
                  <p key={r.id}>
                    {r.branch} · {r.trigger} · {r.status}{" "}
                    {["queued", "running"].includes(r.status) && (
                      <button
                        onClick={() =>
                          run(() => {
                            c.cancel("river", r.id);
                            return "Run cancelled.";
                          }, "Coworker run cancelled")
                        }
                      >
                        Cancel run
                      </button>
                    )}
                  </p>
                ))}
            </>
          )}
          <details>
            <summary>Git memory files</summary>
            {[...w.files].map(([path, body]) => (
              <details key={path}>
                <summary>{path}</summary>
                <pre>{body}</pre>
              </details>
            ))}
          </details>
        </>
      )}
    </>
  );
}
