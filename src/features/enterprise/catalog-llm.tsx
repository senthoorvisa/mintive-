"use client";
import { useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/surfaces";
import {
  call,
  action,
  Modal,
  Copy,
  providers,
  toggle,
  type Controls,
  type Snapshot,
} from "./catalog-client";
type Policy = Snapshot["policies"][number];
const base = "llm-gateway/";
function Price({ m }: { m: Snapshot["models"][number] }) {
  return (
    <StatusBadge tone="neutral">
      ${m.input_usd_per_million} in · ${m.output_usd_per_million} out
    </StatusBadge>
  );
}
function Connect({ data, act }: Controls) {
  const [id, set] = useState("openai"),
    [url, edit] = useState("http://localhost:11434/v1"),
    [available, found] = useState<string[]>([]),
    [enabled, choose] = useState<string[]>([]);
  const seat = id === "claude-seat",
    request = {
      provider: seat ? "anthropic" : id,
      credential: seat ? "seat" : "fixture",
      base_url: id === "openai_compatible" ? url : undefined,
    };
  return (
    <Modal title="Connect LLM Provider">
      <p>Local simulation. Only generated credentials are used.</p>
      <label>
        Provider
        <select
          value={id}
          onChange={(e) => {
            set(e.target.value);
            found([]);
          }}
        >
          {Object.entries(providers).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {id === "openai_compatible" && (
        <label>
          Sample base URL
          <input
            value={url}
            onChange={(e) => {
              edit(e.target.value);
              found([]);
            }}
          />
        </label>
      )}
      <label>
        {seat ? "Claude setup-token" : "API key"}
        <input readOnly value="Generated demo fixture" />
      </label>
      <button
        onClick={() =>
          act(async () => {
            const r = await call(base + "providers/connect", {
              ...request,
              preview: true,
            });
            const ids = r.models.map((m: { id: string }) => m.id);
            found(ids);
            choose(data.providers.find((p) => p.id === id)?.models ?? ids);
            return ids.length + " simulated models discovered.";
          })
        }
      >
        Test connection
      </button>
      {available.length > 0 && (
        <>
          <h3>Enable models</h3>
          {available.map((m) => (
            <label key={m} className="break-all">
              <input
                type="checkbox"
                checked={enabled.includes(m)}
                onChange={() => choose(toggle(enabled, m))}
              />
              {m}
            </label>
          ))}
          <button
            disabled={!enabled.length}
            onClick={() =>
              act(async () => {
                await call(base + "providers/connect", { ...request, enabled });
                return (
                  providers[id] + " connected · " + enabled.length + " enabled."
                );
              })
            }
          >
            Connect provider
          </button>
        </>
      )}
    </Modal>
  );
}
function Providers(props: Controls) {
  return (
    <>
      <h3>LLM providers</h3>
      <Connect {...props} />
      {Object.entries(providers).map(([id, name]) => {
        const p = props.data.providers.find((x) => x.id === id);
        return (
          <article key={id}>
            <header>
              <strong>{name}</strong>
              <StatusBadge tone={p ? "success" : "neutral"}>
                {p ? "Connected · simulated" : "Available"}
              </StatusBadge>
            </header>
            {p && (
              <>
                <p>
                  {p.models.length} enabled ·{" "}
                  {
                    props.data.models.filter((m) => m.provider === p.provider)
                      .length
                  }{" "}
                  synced
                </p>
                <button
                  onClick={() =>
                    props.act(async () => {
                      const result = await call(
                        base + "providers/" + id + "/sync-models",
                        {},
                      );
                      return (
                        name + " · " + result.models.length + " models synced."
                      );
                    })
                  }
                >
                  Sync Models
                </button>
              </>
            )}
          </article>
        );
      })}
    </>
  );
}
function PolicyForm({ data, act, initial }: { initial: Policy } & Controls) {
  const [p, set] = useState(initial);
  function change(values: Partial<Policy>) {
    set({ ...p, ...values });
  }
  const selected = p.models.filter((id) => data.enabled.includes(id));
  return (
    <>
      <label>
        Policy ID
        <input
          readOnly={!!initial.id}
          value={p.id}
          onChange={(e) => change({ id: e.target.value })}
        />
      </label>
      <label>
        Policy name
        <input
          value={p.name}
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <details>
        <summary>Allowed models · {selected.length} selected</summary>
        <p>Estimated USD per million tokens</p>
        {data.providerTypes.map((k) => (
          <div key={k}>
            <h3>{providers[k]}</h3>
            {data.models
              .filter((m) => m.provider === k && data.enabled.includes(m.id))
              .map((m) => (
                <div key={m.id}>
                  <label className="break-all">
                    <input
                      type="checkbox"
                      checked={selected.includes(m.id)}
                      onChange={() => {
                        const models = toggle(selected, m.id);
                        change({
                          models,
                          default_model: models.includes(p.default_model)
                            ? p.default_model
                            : (models[0] ?? ""),
                        });
                      }}
                    />
                    {m.id}
                    <Price m={m} />
                  </label>
                </div>
              ))}
          </div>
        ))}
      </details>
      <label>
        Default model
        <select
          value={selected.includes(p.default_model) ? p.default_model : ""}
          onChange={(e) => change({ default_model: e.target.value })}
        >
          <option disabled value="">
            Select a default
          </option>
          {selected.map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
      </label>
      <label>
        Monthly budget (USD)
        <input
          type="number"
          min={0}
          step="0.000001"
          value={p.monthly_budget_usd}
          onChange={(e) =>
            change({ monthly_budget_usd: Number(e.target.value) })
          }
        />
      </label>
      <label>
        Default per-user cap (USD)
        <input
          type="number"
          min={0}
          placeholder="Unlimited"
          value={p.default_per_user_cap_usd ?? ""}
          onChange={(e) =>
            change({
              default_per_user_cap_usd: e.target.value
                ? Number(e.target.value)
                : null,
            })
          }
        />
      </label>
      <h3>Access List</h3>
      {(["river", "morgan"] as const).map((user) => (
        <article key={user}>
          <label>
            {user} access
            <select
              value={p.access[user] ?? ""}
              disabled={user === "river"}
              onChange={(e) =>
                change({
                  access: { ...p.access, [user]: e.target.value || undefined },
                })
              }
            >
              <option value="">No access</option>
              <option value="can_use">Can use</option>
              <option value="can_edit">Can edit</option>
            </select>
          </label>
          <label>
            {user} cap override (USD)
            <input
              type="number"
              min={0}
              placeholder="Use default"
              value={p.overrides[user] ?? ""}
              onChange={(e) =>
                change({
                  overrides: {
                    ...p.overrides,
                    [user]: e.target.value ? Number(e.target.value) : undefined,
                  },
                })
              }
            />
          </label>
        </article>
      ))}
      <button
        disabled={!p.id || !selected.includes(p.default_model)}
        onClick={() =>
          act(async () => {
            await action("policy", { ...p, models: selected });
            return "Policy saved.";
          })
        }
      >
        Save policy
      </button>
    </>
  );
}
function Policies(props: Controls) {
  const [id, select] = useState(props.data.policies[0].id);
  const initial = props.data.policies.find((p) => p.id === id) ?? {
    ...props.data.policies[0],
    id: "",
    name: "New policy",
  };
  return (
    <>
      <h3>LLM policies</h3>
      <label>
        Edit policy
        <select value={id} onChange={(e) => select(e.target.value)}>
          {props.data.policies.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
          <option value="">Create policy</option>
        </select>
      </label>
      <PolicyForm {...props} key={id} initial={initial} />
    </>
  );
}
export function Setup({
  act,
  data,
  hooks = false,
}: { hooks?: boolean } & Controls) {
  const clients = hooks
    ? ["Claude Code", "Cursor", "Codex", "GitHub Copilot"]
    : [
        "Claude Code",
        "Claude Desktop",
        "Codex",
        "ChatGPT Work",
        "OpenCode",
        "Agent SDKs",
      ];
  const [client, set] = useState(clients[0]),
    [os, system] = useState("Windows"),
    [manager, manage] = useState("Intune"),
    [policy, select] = useState(data.policies[0].id),
    [text, show] = useState(""),
    [config, display] = useState("");
  return (
    <Modal
      title={hooks ? "Install Coding-Agent Hooks" : "Connect Client / CLI"}
    >
      <p>
        Demo setup only. Commands generate local previews without changing your
        clients.
      </p>
      <label>
        Client
        <select
          value={client}
          onChange={(e) => {
            show("");
            set(e.target.value);
          }}
        >
          {clients.map((c) => (
            <option value={c} key={c}>
              {c === "Agent SDKs" ? "SDKs" : c}
            </option>
          ))}
        </select>
      </label>
      {hooks ? (
        <>
          <label>
            OS
            <select
              value={os}
              onChange={(e) => {
                show("");
                system(e.target.value);
              }}
            >
              <option>Windows</option>
              <option>macOS</option>
            </select>
          </label>
          <label>
            MDM
            <select
              value={manager}
              onChange={(e) => {
                show("");
                manage(e.target.value);
              }}
            >
              {["Intune", "Jamf", "Kandji", "JumpCloud"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <label>
          Policy
          <select
            value={policy}
            onChange={(e) => {
              show("");
              select(e.target.value);
            }}
          >
            {data.policies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        onClick={() =>
          act(async () => {
            const r = await action("setup", { client, policy, os, manager });
            display(JSON.stringify(r.config, null, 2));
            show(
              hooks
                ? r.script
                : "node scripts/llm-demo.mjs config --policy " +
                    policy +
                    " --region " +
                    data.region +
                    ' --client "' +
                    client +
                    '"',
            );
            return "Setup preview generated.";
          })
        }
      >
        Generate setup
      </button>
      {hooks && (
        <button
          onClick={() =>
            act(async () => {
              const r = await action("hook", { client, text: "Demo activity" });
              return "Hook received · " + r.action;
            })
          }
        >
          Send test hook
        </button>
      )}
      {text && (
        <>
          <Copy text={text} />
          {!hooks && <Copy text={config} />}
        </>
      )}
    </Modal>
  );
}
function Playground({ data, act }: Controls) {
  const [id, choose] = useState(data.policies[0].id),
    [model, set] = useState(""),
    [caller, user] = useState("river"),
    [prompt, edit] = useState("Summarize this demo release."),
    [answer, show] = useState(""),
    [record, link] = useState("");
  const p = data.policies.find((p) => p.id === id)!,
    models = p.models.filter((m) => data.enabled.includes(m)),
    selected = models.includes(model)
      ? model
      : models.includes(p.default_model)
        ? p.default_model
        : models[0];
  return (
    <>
      <h3>Test LLM Gateway</h3>
      <p>Stream a simulated response with estimated token counts and cost.</p>
      <label>
        Playground policy
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            set("");
          }}
        >
          {data.policies.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Model
        <select value={selected ?? ""} onChange={(e) => set(e.target.value)}>
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Caller
        <select value={caller} onChange={(e) => user(e.target.value)}>
          <option>river</option>
          <option>morgan</option>
        </select>
      </label>
      <label>
        Sample prompt
        <textarea value={prompt} onChange={(e) => edit(e.target.value)} />
      </label>
      <button
        disabled={!selected || !prompt}
        onClick={() =>
          act(async () => {
            show("");
            link("");
            const r = await call(
              base + "playground/chat",
              { prompt, policy: id, model: selected, caller, stream: true },
              show,
            );
            link(r.audit_event_id);
            return (
              r.input_tokens +
              " input tokens · " +
              r.output_tokens +
              " output tokens · $" +
              r.cost_usd +
              " · " +
              r.gateway_overhead_ms.toFixed(2) +
              " ms gateway overhead"
            );
          })
        }
      >
        Send test message
      </button>
      <p aria-live="polite">{answer}</p>
      {record && (
        <Link href={"/app/monitor/activity#" + record}>
          View signed audit record
        </Link>
      )}
    </>
  );
}
export function LLM({ path, ...props }: Controls & { path: string }) {
  return (
    <>
      <Setup {...props} />
      {path.endsWith("policies") ? (
        <Policies {...props} />
      ) : path.endsWith("providers") ? (
        <>
          <Providers {...props} />
          <Modal title="Test LLM Gateway">
            <Playground {...props} />
          </Modal>
        </>
      ) : (
        <>
          <Playground {...props} />
          <Providers {...props} />
          <Policies {...props} />
        </>
      )}
    </>
  );
}
