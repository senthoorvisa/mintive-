"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import { templates, starterSource } from "@/lib/repositories/middleware-demo";
import { phases, type Phase } from "@/lib/repositories/policy-rules";
const rule = {
  id: "review-notes",
  scope: "org",
  phase: "Pre",
  tool: "",
  keyword: "review",
  action: "flag",
};
const limit = {
  id: "sample-burst",
  target: "*",
  limit: 3,
  period: "minute",
  applies_to: "each_caller",
  connector: "",
  tools: [],
  mode: "monitor_only",
  on_unavailable: "allow",
};
function config(index: number) {
  return {
    id: "middleware-" + (index + 1),
    template: templates[index],
    source: starterSource(templates[index]),
    scope: "vmcp",
    target: "research",
    phase: "Pre",
    ips: ["192.0.2.1"],
    allowed_domains: [
      [
        "",
        "bedrock.example.test",
        "bedrock.example.test",
        "armor.example.test",
        "moderation.example.test",
        "teleskope.example.test",
      ][index],
    ].filter(Boolean),
    failure_mode: "fail_closed",
    timeout: 2000,
  };
}
export function PolicyLab({ env, run }: RuntimeProps) {
  const g = env.virtual.governance,
    [tab, setTab] = useState("Rules"),
    [ruleText, setRule] = useState(JSON.stringify(rule, null, 2)),
    [limitText, setLimit] = useState(JSON.stringify(limit, null, 2)),
    [index, setIndex] = useState(0),
    [mw, setMw] = useState(JSON.stringify(config(0), null, 2)),
    [scope, setScope] = useState("research"),
    [tool, setTool] = useState("release__read"),
    [phase, setPhase] = useState<Phase>("Pre"),
    [data, setData] = useState('{"message":"review sample"}'),
    [ip, setIp] = useState("::ffff:192.0.2.1"),
    [scenario, setScenario] = useState("clean"),
    [connector, setConnector] = useState("fixture"),
    [actor, setActor] = useState("river");
  const ctx = { bundle: scope, actor, connector, tool, clientIp: ip },
    txt = tab === "Rules" ? ruleText : tab === "Rate limits" ? limitText : mw;
  return (
    <>
      <h3>Gateway policy lab</h3>
      {["Rules", "Rate limits", "Middleware"].map((x) => (
        <button key={x} aria-pressed={tab === x} onClick={() => setTab(x)}>
          {x}
        </button>
      ))}
      <p>
        {tab === "Middleware"
          ? "Run one of six local JavaScript template simulations. Provider replies and outbound requests use fixtures."
          : tab === "Rules"
            ? "Match synthetic calls and coding-agent hooks. Dry runs use the current saved rules."
            : "Limits apply together across matching gateways. Monitoring and enforcement have independent counters."}
      </p>
      {tab === "Middleware" && (
        <label>
          Starter template
          <select
            value={index}
            onChange={(e) => {
              const i = Number(e.target.value);
              setIndex(i);
              setMw(JSON.stringify(config(i), null, 2));
            }}
          >
            {templates.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Policy definition
        <textarea
          rows={9}
          value={txt}
          onChange={(e) =>
            (tab === "Rules"
              ? setRule
              : tab === "Rate limits"
                ? setLimit
                : setMw)(e.target.value)
          }
        />
      </label>
      <button
        onClick={() =>
          run(() => {
            g.manage("river");
            const input = JSON.parse(txt);
            if (tab === "Rules") g.rules.save(input);
            else if (tab === "Rate limits") g.limits.set(input);
            else g.middleware.save(input);
            return "Policy saved.";
          }, "Gateway policy saved")
        }
      >
        Save policy
      </button>
      {tab === "Middleware" &&
        g.middleware.list().map((d) => (
          <article key={d.id}>
            <strong>{d.id}</strong> · version {d.pin} ·{" "}
            {d.enabled ? "Enabled" : "Disabled"} ·{" "}
            {d.hasSecret ? "Fixture sealed" : "No fixture secret"}
            <label>
              Pinned version
              <select
                value={d.pin}
                onChange={(e) =>
                  run(() => {
                    g.middleware.pin(d.id, Number(e.target.value));
                    return "Pin updated.";
                  }, "Middleware version pinned")
                }
              >
                {d.versions.map((_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
            </label>
            <button
              onClick={() =>
                run(() => {
                  g.middleware.enable(d.id, !d.enabled);
                  return "Middleware state updated.";
                }, "Middleware updated")
              }
            >
              {d.enabled ? "Disable" : "Enable"}
            </button>
            <button
              onClick={() =>
                run(async () => {
                  await g.middleware.secret(d.id);
                  return "Synthetic middleware secret sealed.";
                }, "Middleware secret saved")
              }
            >
              Seal fixture secret
            </button>
          </article>
        ))}
      {tab !== "Middleware" && (
        <details>
          <summary>Saved policies</summary>
          <pre>
            {JSON.stringify(
              tab === "Rules" ? g.rules.list() : g.limits.list(),
              null,
              2,
            )}
          </pre>
        </details>
      )}
      <h3>Test context</h3>
      {[
        ["Virtual MCP", scope, setScope],
        ["Connector ID", connector, setConnector],
        ["Caller", actor, setActor],
        ["Tool", tool, setTool],
        ["Client IP", ip, setIp],
      ].map(([label, value, set]) => (
        <label key={String(label)}>
          {String(label)}
          <input
            value={String(value)}
            onChange={(e) => (set as (s: string) => void)(e.target.value)}
          />
        </label>
      ))}
      <label>
        Hook or phase
        <select
          value={phase}
          onChange={(e) => setPhase(e.target.value as Phase)}
        >
          {phases.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        Sample data
        <textarea value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      {tab === "Middleware" && (
        <label>
          Provider fixture
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
          >
            {["clean", "flagged", "timeout", "error"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      )}
      {tab === "Rate limits" && (
        <label>
          <input
            type="checkbox"
            defaultChecked
            onChange={(e) => g.limits.available(e.target.checked)}
          />
          Rate limit service available
        </label>
      )}
      <button
        onClick={() =>
          run(async () => {
            const payload = JSON.parse(data);
            if (tab === "Rate limits") {
              const hits = g.limits.take(scope, actor, connector, tool);
              return hits.length
                ? "Monitor limit reached · " + hits.join(", ")
                : "Sample call admitted.";
            }
            return JSON.stringify(
              tab === "Rules"
                ? await g.policy(ctx, phase, payload)
                : await g.middleware.dryrun(
                    JSON.parse(mw).id,
                    ctx,
                    payload,
                    scenario,
                  ),
              null,
              2,
            );
          })
        }
      >
        {tab === "Rate limits" ? "Consume sample call" : "Dry run"}
      </button>
    </>
  );
}
