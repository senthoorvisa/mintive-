"use client";
import { useState } from "react";
import {
  action,
  call,
  Modal,
  Copy,
  Approval,
  toggle,
  type Controls,
  type Snapshot,
} from "./catalog-client";
import { Marketplace } from "./catalog-market";
import { StatusBadge } from "@/components/ui/surfaces";
import type { ToolSpec } from "@/lib/repositories/manifest-demo";
const types = [
  "Remote MCP URL",
  "Hosted MCP Server",
  "Import from OpenAPI / API Docs",
];
const names = (text: string) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
function Custom({ act }: Controls) {
  const [tab, select] = useState(types[0]),
    [name, rename] = useState("Demo connector"),
    [source, set] = useState("https://notes.example.test/mcp"),
    [auth, mode] = useState("None"),
    [prefix, change] = useState("Bearer "),
    [global, setGlobal] = useState(""),
    [personal, setPersonal] = useState(""),
    [network, route] = useState(false),
    [tools, found] = useState<ToolSpec[]>([]),
    [selected, pick] = useState<string[]>([]),
    [spec, paste] = useState(
      "openapi: 3.1.0\npaths:\n  /notes:\n    get:\n      operationId: list_notes",
    );
  const hosted = tab === types[1],
    input = {
      name,
      source,
      auth,
      prefix,
      hosted,
      network,
      globalEnv: names(global),
      personalEnv: names(personal),
    };
  return (
    <Modal title="Add Custom MCP">
      <p>
        Simulation only. Use sample locations and variable names. No secrets,
        downloads or command execution.
      </p>
      {types.map((t) => (
        <button
          aria-pressed={t === tab}
          key={t}
          onClick={() => {
            select(t);
            found([]);
            set(
              t === types[1]
                ? "npx @playwright/mcp"
                : "https://notes.example.test/mcp",
            );
            mode("None");
            route(false);
            setGlobal("");
            setPersonal("");
          }}
        >
          {t}
        </button>
      ))}
      <label>
        Name
        <input value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      {tab === types[2] ? (
        <>
          <label>
            Base API URL
            <input value={source} onChange={(e) => set(e.target.value)} />
          </label>
          <p>
            Use https://notes.example.test/openapi.json for URL discovery or
            paste your sample JSON or YAML.
          </p>
          <label>
            OpenAPI spec or URL
            <textarea
              rows={8}
              value={spec}
              onChange={(e) => paste(e.target.value)}
            />
          </label>
          <button
            onClick={() =>
              act(async () => {
                const r = await call("mcp-gateway/connectors/from-openapi", {
                  name,
                  base_url: source,
                  ...(spec.startsWith("https://") ? { url: spec } : { spec }),
                });
                return "Generated " + r.tools.length + " tools · " + r.alias;
              })
            }
          >
            Convert and attach
          </button>
        </>
      ) : (
        <>
          <label>
            {hosted ? "Container image or npx / uvx command" : "Remote URL"}
            <input
              value={source}
              onChange={(e) => {
                set(e.target.value);
                found([]);
              }}
            />
          </label>
          {hosted ? (
            <>
              <p>
                Separate environment names with commas. Use the one-time browser
                links after attaching.
              </p>
              <label>
                Global environment names
                <input
                  value={global}
                  onChange={(e) => setGlobal(e.target.value)}
                />
              </label>
              <label>
                Per-user environment names
                <input
                  value={personal}
                  onChange={(e) => setPersonal(e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Authentication
                <select value={auth} onChange={(e) => mode(e.target.value)}>
                  {[
                    "None",
                    "Bearer / API Key",
                    "Per-User OAuth",
                    "Service Account",
                    "Secret Provider",
                    "Private Network",
                  ].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              {auth === "Bearer / API Key" && (
                <label>
                  Header prefix
                  <input
                    value={prefix}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          {(hosted || auth === "Private Network") && (
            <label>
              Private network
              <select
                value={network || auth === "Private Network" ? "demo" : ""}
                onChange={(e) => route(!!e.target.value)}
              >
                {hosted && <option value="">None</option>}
                <option value="demo">Demo private network</option>
              </select>
            </label>
          )}
          <button
            onClick={() =>
              act(async () => {
                const r = await action("custom", { ...input, preview: true });
                found(r.tools);
                pick(r.tools.map((t: ToolSpec) => t.name));
                return "Simulated discovery complete.";
              })
            }
          >
            Discover Tools
          </button>
          {tools.map((t) => (
            <article key={t.name}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(t.name)}
                  onChange={() => pick(toggle(selected, t.name))}
                />
                {t.name}
              </label>
              <pre>{JSON.stringify(t.inputSchema, null, 2)}</pre>
            </article>
          ))}
          {!!tools.length && (
            <button
              disabled={!selected.length}
              onClick={() =>
                act(async () => {
                  const r = await action("custom", {
                    ...input,
                    preview: false,
                    tools: selected,
                  });
                  found([]);
                  return "Attached " + r.alias + " to the team vMCP.";
                })
              }
            >
              Save and attach
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
function Hosted({ data, act }: Controls) {
  const [link, set] = useState(() =>
    typeof location !== "undefined" && location.hash.startsWith("#submission=")
      ? location.hash
      : "",
  );
  return (
    <>
      {data.hosted.map((h) => (
        <article key={h.id}>
          <strong>{h.name}</strong>
          {h.missing.length ? (
            h.missing.map((name) => (
              <button
                key={name}
                onClick={() =>
                  act(async () => {
                    set((await action("link", { id: h.id, name })).link);
                    return "One-time browser link ready.";
                  })
                }
              >
                Create one-time link · {name}
              </button>
            ))
          ) : (
            <StatusBadge tone="success">Ready</StatusBadge>
          )}
        </article>
      ))}
      {link && (
        <>
          <a target="_blank" href={"/app/mcp" + link}>
            Open one-time browser link
          </a>
          <button
            onClick={() =>
              act(async () => {
                await action("submit", { link });
                set("");
                history.replaceState(null, "", location.pathname);
                return "Generated environment fixture submitted.";
              })
            }
          >
            Submit demo fixture
          </button>
        </>
      )}
    </>
  );
}
function Bundle({ data, act }: Controls) {
  const [approval, requireApproval] = useState(data.bundle.approval),
    [ttl, expiry] = useState(data.bundle.ttl),
    [rate, limit] = useState(data.rate.limit),
    [period, unit] = useState<string>(data.rate.period);
  return (
    <>
      <h3>Virtual MCP · {data.bundle.connectors.length} connectors</h3>
      <p>
        Install connectors from the catalog to add them to this bundle. Tool
        changes take effect immediately.
      </p>
      {data.bundle.connectors.map((c) => (
        <details key={c.id}>
          <summary>
            {c.alias} ·{" "}
            {
              data.inventory.filter((t) => t.connector === c.id && t.enabled)
                .length
            }{" "}
            enabled
          </summary>
          {data.inventory
            .filter((t) => t.connector === c.id)
            .map((t) => (
              <div key={t.name}>
                <label className="break-all">
                  <input
                    type="checkbox"
                    checked={t.enabled}
                    onChange={() =>
                      act(async () => {
                        await action("toggle", {
                          name: t.name,
                          enabled: !t.enabled,
                        });
                        return "Tool access updated.";
                      })
                    }
                  />
                  {t.name}
                </label>
                {t.overLimit && (
                  <StatusBadge tone="warning">Over 64 characters</StatusBadge>
                )}
              </div>
            ))}
        </details>
      ))}
      <label>
        <input
          type="checkbox"
          checked={approval}
          onChange={(e) => requireApproval(e.target.checked)}
        />
        Require single-use approval
      </label>
      <label>
        Lifetime in seconds (30–86400)
        <input
          type="number"
          min={30}
          max={86400}
          value={ttl}
          onChange={(e) => expiry(Number(e.target.value))}
        />
      </label>
      <label>
        Token bucket per caller
        <input
          type="number"
          min={1}
          value={rate}
          onChange={(e) => limit(Number(e.target.value))}
        />
      </label>
      <label>
        Period
        <select value={period} onChange={(e) => unit(e.target.value)}>
          <option>minute</option>
          <option>hour</option>
          <option>day</option>
        </select>
      </label>
      <button
        onClick={() =>
          act(async () => {
            await action("bundle", { approval, ttl, rate, period });
            return "Bundle settings saved.";
          })
        }
      >
        Save bundle settings
      </button>
    </>
  );
}
function example(t: Snapshot["vmcps"][number]["tools"][number]) {
  if (t.name === "demo__echo") return '{"message":"Hello"}';
  if (["demo__add", "demo__multiply"].includes(t.name))
    return '{"a":12,"b":30}';
  return JSON.stringify(
    Object.fromEntries(
      Object.keys(t.inputSchema.properties ?? {}).map((k) => [k, "sample"]),
    ),
  );
}
function Tester({ data, act }: Controls) {
  const b = data.vmcps[0],
    base = "mcp-gateway/vmcps/" + b.id + "/";
  const [tool, select] = useState("demo__add"),
    [args, edit] = useState('{"a":12,"b":30}'),
    [output, show] = useState(""),
    [pending, request] = useState(""),
    [approved, allow] = useState(""),
    [configs, set] = useState<{ client: string; snippet: string }[]>([]);
  const current = b.tools.find((t) => t.name === tool);
  return (
    <>
      <h3>Test Tool Call</h3>
      <p>
        Echo and arithmetic run locally. Other tools return simulated responses.
      </p>
      <label>
        Tool
        <select
          value={current ? tool : ""}
          onChange={(e) => {
            select(e.target.value);
            edit(example(b.tools.find((t) => t.name === e.target.value)!));
            request("");
            allow("");
            show("");
          }}
        >
          <option disabled value="">
            Choose a tool
          </option>
          {b.tools.map((t) => (
            <option key={t.name}>{t.name}</option>
          ))}
        </select>
      </label>
      <label>
        Arguments
        <input
          value={args}
          onChange={(e) => {
            edit(e.target.value);
            request("");
            allow("");
          }}
        />
      </label>
      {data.bundle.approval && !approved ? (
        <button
          disabled={!current || !!pending}
          onClick={() =>
            act(async () => {
              request(
                (
                  await action("request", {
                    name: tool,
                    arguments: JSON.parse(args),
                  })
                ).id,
              );
              return "Approval requested.";
            })
          }
        >
          Request approval
        </button>
      ) : (
        <button
          disabled={!current}
          onClick={() =>
            act(async () => {
              show("");
              allow("");
              const r = await call(base + "test-tool", {
                name: tool,
                arguments: JSON.parse(args),
                approval: approved,
              });
              show(
                "Result · " +
                  JSON.stringify(r.result) +
                  "\n" +
                  r.trace.join(" → ") +
                  "\nAudit · " +
                  r.audit_event_id,
              );
              return "Tool completed.";
            })
          }
        >
          Run tool
        </button>
      )}
      {pending && (
        <Approval
          id={pending}
          act={act}
          done={(ok) => {
            allow(ok ? pending : "");
            request("");
          }}
        />
      )}
      <Modal title="Connect to Client">
        <p>Local examples. Hosted clients cannot reach localhost.</p>
        <button
          onClick={() =>
            act(async () => {
              set(await call(base + "client-configs"));
              return "Client configurations ready.";
            })
          }
        >
          Generate configs
        </button>
        {configs.map((c) => (
          <article key={c.client}>
            <strong>{c.client}</strong>
            <Copy text={c.snippet} />
          </article>
        ))}
      </Modal>
      {output && <pre>{output}</pre>}
      <details>
        <summary>Tool input schema</summary>
        <pre>{JSON.stringify(current?.inputSchema, null, 2)}</pre>
      </details>
    </>
  );
}
export function MCP({ path, ...props }: Controls & { path: string }) {
  const registry = path.endsWith("registry"),
    policies = path.endsWith("policies");
  return (
    <>
      <Custom {...props} />
      <Hosted {...props} />
      {!registry && !policies && <Tester {...props} />}
      {!registry && <Bundle {...props} />}
      {!policies && <Marketplace filter="mcp" act={props.act} />}
    </>
  );
}
