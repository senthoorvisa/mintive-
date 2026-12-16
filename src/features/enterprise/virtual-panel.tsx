"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import { clients } from "@/lib/repositories/virtual-mcp";
import { demoProtocol } from "@/lib/repositories/mcp-protocol";
import { OAuthPreview } from "./virtual-oauth";
import type { Manifest } from "@/lib/repositories/manifest-demo";
const sample: Manifest = {
  instructions: "Read synthetic research notes.",
  tools: [
    {
      name: "read_note",
      description: "Read a sample note.",
      inputSchema: { type: "object", properties: { note: { type: "string" } } },
    },
  ],
};
export function BundlePanel({ env, run }: RuntimeProps) {
  const v = env.virtual,
    admin = "river",
    [actor, setActor] = useState("river"),
    [slug, setSlug] = useState("research"),
    [name, setName] = useState("Research desk"),
    [desc, setDesc] = useState("Explore sample research notes."),
    [chosen, choose] = useState("");
  const store = v.store(actor),
    bundle = store.find((b) => b.slug === chosen) ?? store[0];
  return (
    <>
      <h3>Virtual MCP store</h3>
      <label>
        Browse store as
        <select value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="river">River</option>
          <option value="morgan">Morgan</option>
        </select>
      </label>
      {actor === admin && (
        <details open={store.every((b) => b.slug === "default-team")}>
          <summary>Create virtual MCP</summary>
          <label>
            Bundle slug
            <input value={slug} onChange={(e) => setSlug(e.target.value)} />
          </label>
          <label>
            Display name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Description
            <input value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <button
            onClick={() =>
              run(() => {
                v.create(slug, name, desc, actor);
                choose(slug);
                return "Virtual MCP created.";
              }, "Virtual MCP created")
            }
          >
            Create virtual MCP
          </button>
        </details>
      )}
      {bundle ? (
        <>
          <label>
            Available virtual MCPs
            <select
              value={bundle.slug}
              onChange={(e) => choose(e.target.value)}
            >
              {store.map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.display}
                </option>
              ))}
            </select>
          </label>
          <p>{bundle.description}</p>
          <BundleDetails
            key={bundle.slug + actor}
            env={env}
            run={run}
            actor={actor}
            bundle={bundle}
          />
        </>
      ) : (
        <p>No virtual MCP is available to this member.</p>
      )}
    </>
  );
}
type BundleInfo = ReturnType<RuntimeProps["env"]["virtual"]["store"]>[number];
function BundleDetails({
  env,
  run,
  actor,
  bundle: b,
}: RuntimeProps & { actor: string; bundle: BundleInfo }) {
  const v = env.virtual,
    admin = actor === "river",
    installed = env.gateway.snapshot().connectors;
  const [title, setTitle] = useState(b.display),
    [description, setDescription] = useState(b.description),
    [instructions, setInstructions] = useState(b.instructions),
    [entire, setEntire] = useState(b.entire),
    [require, setRequire] = useState(b.approval),
    [ttl, setTtl] = useState(String(b.ttl)),
    [separate, setSeparate] = useState(b.separate);
  const [selected, setSelected] = useState(""),
    [alias, setAlias] = useState("notes"),
    [manifest, setManifest] = useState(JSON.stringify(sample, null, 2)),
    [client, setClient] = useState<string>(clients[0]),
    [tool, setTool] = useState(""),
    [args, setArgs] = useState('{"note":"sample-1"}'),
    [approval, setApproval] = useState(""),
    [connection, setConnection] = useState(""),
    [receipt, setReceipt] = useState("");
  const connector = selected || installed[0]?.id || "",
    tools = v.list(b.slug, actor, client),
    name = tool || tools[0]?.name || "",
    requests = v.approvals
      .list()
      .filter((r) => r.bundle === b.slug && (admin || r.actor === actor));
  return (
    <>
      {admin && (
        <>
          <details>
            <summary>Bundle settings and access</summary>
            <label>
              Bundle title
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              Store description
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              Model instructions
              <input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={entire}
                onChange={(e) => setEntire(e.target.checked)}
              />
              Entire organization can use
            </label>
            <label>
              <input
                type="checkbox"
                checked={require}
                onChange={(e) => setRequire(e.target.checked)}
              />
              Require approval for every call
            </label>
            <label>
              Approval lifetime (seconds)
              <input
                type="number"
                value={ttl}
                onChange={(e) => setTtl(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={separate}
                onChange={(e) => setSeparate(e.target.checked)}
              />
              Require a different approver
            </label>
            <button
              onClick={() =>
                run(() => {
                  v.configure(b.slug, actor, {
                    display: title,
                    description,
                    instructions,
                    entire,
                    approval: require,
                    ttl: Number(ttl),
                    separate,
                  });
                  return "Bundle settings saved.";
                }, "Virtual MCP configuration updated")
              }
            >
              Save bundle settings
            </button>
          </details>
          <h3>Connector tools</h3>
          <button
            onClick={() =>
              run(() => {
                setSelected(
                  env.gateway.install({
                    name: "Notes fixture",
                    url: "https://notes.example.test/mcp",
                    mode: "Shared API key",
                  }),
                );
                return "Sample connector installed.";
              }, "Connector installed")
            }
          >
            Install notes fixture
          </button>
          {installed.length > 0 && (
            <>
              <label>
                Registry connector
                <select
                  value={connector}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {installed.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tool namespace
                <input
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </label>
              <button
                onClick={() =>
                  run(() => {
                    v.attach(b.slug, connector, alias, actor);
                    return "Connector attached.";
                  }, "Virtual MCP connector attached")
                }
              >
                Attach connector
              </button>
              <details open>
                <summary>Connector manifest</summary>
                <label>
                  Manifest JSON
                  <textarea
                    rows={6}
                    value={manifest}
                    onChange={(e) => setManifest(e.target.value)}
                  />
                </label>
                <button
                  onClick={() =>
                    run(() => {
                      v.publish(connector, JSON.parse(manifest), actor);
                      return "Manifest checked.";
                    }, "Manifest change")
                  }
                >
                  Publish manifest
                </button>
                {v.manifest
                  .alerts()
                  .filter((a) => a.connector === connector)
                  .map((a) => (
                    <details key={a.version}>
                      <summary>
                        Revision {a.version} · simulated Slack drift alert
                      </summary>
                      {a.changes.map((c) => (
                        <p key={c.field}>
                          {c.field} ·{" "}
                          <code>
                            {c.before}
                            <del>{c.removed}</del>
                            <ins>{c.added}</ins>
                            {c.after}
                          </code>
                        </p>
                      ))}
                    </details>
                  ))}
              </details>
            </>
          )}
          {v.inventory(b.slug, actor).map((t) => (
            <article key={t.name}>
              <strong>{t.name}</strong> ·{" "}
              {t.enabled ? "Enabled" : "Disabled or awaiting review"}{" "}
              {t.overLimit && " · Over 64 characters"}
              {(["connector", "bundle"] as const).map((scope) => (
                <span key={scope}>
                  {[true, false].map((on) => (
                    <button
                      key={String(on)}
                      onClick={() =>
                        run(() => {
                          v.curate(b.slug, t.name, on, actor, scope);
                          return "Tool curation updated.";
                        }, "Tool curation updated")
                      }
                    >
                      {on ? "Enable" : "Disable"} for {scope}
                    </button>
                  ))}
                </span>
              ))}
            </article>
          ))}
        </>
      )}
      {b.connectors.map((c) => (
        <p key={c.id}>
          {c.alias} ·{" "}
          {c.healthy && c.connected && !c.missing.length
            ? "Ready"
            : "Connection required"}{" "}
          {admin && (
            <button
              onClick={() =>
                run(() => {
                  v.detach(b.slug, c.id, actor);
                  return "Connector detached.";
                }, "Connector detached")
              }
            >
              Detach {c.alias}
            </button>
          )}
        </p>
      ))}
      <h3>Client inspector</h3>
      <label>
        Client profile
        <select value={client} onChange={(e) => setClient(e.target.value)}>
          {clients.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          run(async () => {
            setReceipt(
              JSON.stringify(
                await demoProtocol(v, {
                  slug: b.slug,
                  path: "/mcp",
                  method: "POST",
                  actor,
                  client,
                  body: { method: "tools/list" },
                }),
                null,
                2,
              ),
            );
            return "Tool list received.";
          })
        }
      >
        Preview tools/list
      </button>
      <label>
        Tool
        <select value={name} onChange={(e) => setTool(e.target.value)}>
          {tools.map((t) => (
            <option key={t.name}>{t.name}</option>
          ))}
        </select>
      </label>
      <label>
        Sample arguments
        <textarea value={args} onChange={(e) => setArgs(e.target.value)} />
      </label>
      {b.approval && (
        <button
          disabled={!name}
          onClick={() =>
            run(async () => {
              setApproval(
                await v.request(b.slug, actor, name, JSON.parse(args)),
              );
              return "Single-use approval requested.";
            })
          }
        >
          Request approval
        </button>
      )}
      {requests.map((r) => (
        <p key={r.id}>
          {r.tool} · {r.actor} · {r.status}{" "}
          {admin &&
            r.status === "created" &&
            [true, false].map((ok) => (
              <button
                key={String(ok)}
                onClick={() =>
                  run(async () => {
                    await v.decide(r.id, actor, ok);
                    return "Decision signed.";
                  })
                }
              >
                {ok ? "Approve" : "Deny"}
              </button>
            ))}
          {r.actor === actor && r.status === "approved" && (
            <button onClick={() => setApproval(r.id)}>Select approval</button>
          )}
        </p>
      ))}
      <button
        disabled={!name}
        onClick={() =>
          run(async () => {
            const result = await v.call(
              b.slug,
              actor,
              name,
              JSON.parse(args),
              approval,
            );
            setReceipt(JSON.stringify(result, null, 2));
            setConnection(result.error?.connector ?? "");
            return result.error
              ? "Sample connection required."
              : "Sample call complete.";
          })
        }
      >
        Invoke tool
      </button>
      {connection && (
        <a
          href={"#connect=" + connection}
          onClick={(e) => {
            e.preventDefault();
            run(() => {
              env.gateway.connectUser(connection, actor);
              setConnection("");
              return "Demo user connected. Hosted environment slots use the Hosted runtime submission link.";
            }, "Sample user connected");
          }}
        >
          Connect sample user
        </a>
      )}
      {receipt && <pre>{receipt}</pre>}
      <OAuthPreview env={env} run={run} slug={b.slug} actor={actor} />
    </>
  );
}
