"use client";
import Link from "next/link";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import { vendors, modes, catalog } from "@/lib/repositories/connector-demo";
type Props = { env: Environment; run: Actions["run"] };
function useOperation({ env, run }: Props) {
  return (label: string, fn: () => unknown) =>
    run(async () => {
      await fn();
      await env.audit.ingest(label, "river");
      return label + ".";
    });
}
export function NetworkPanel(props: Props) {
  const { gateway } = props.env,
    perform = useOperation(props);
  const [name, setName] = useState("Research network"),
    [hosts, setHosts] = useState("tools.demo.internal"),
    [cidrs, setCidrs] = useState("");
  const list = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  return (
    <>
      <h3>Private networks</h3>
      <p>
        Model an outbound agent with an explicit destination allowlist. A sample
        heartbeat expires after 30 seconds.
      </p>
      <label>
        Network name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Allowed hosts
        <input value={hosts} onChange={(e) => setHosts(e.target.value)} />
      </label>
      <label>
        Allowed IPv4 ranges
        <input
          value={cidrs}
          onChange={(e) => setCidrs(e.target.value)}
          placeholder="10.42.0.0/16"
        />
      </label>
      <button
        onClick={() =>
          perform("Private network created", () =>
            gateway.createNetwork(name, list(hosts), list(cidrs)),
          )
        }
      >
        Create network
      </button>
      {gateway.snapshot().networks.map((n) => (
        <article key={n.id}>
          <h4>
            {n.name} · {n.ready ? "Ready" : "Offline"}
          </h4>
          <p>
            Enrollment {n.enrollment} · {[...n.hosts, ...n.cidrs].join(", ")}
          </p>
          <button
            onClick={() =>
              perform("Local agent started", () => gateway.startAgent(n.id))
            }
          >
            Start simulated agent
          </button>
          <button
            onClick={() =>
              perform("Agent heartbeat received", () =>
                gateway.heartbeat(n.id, n.enrollment),
              )
            }
          >
            Send heartbeat
          </button>
          <button
            onClick={() =>
              perform("Agent disconnected", () => gateway.disconnect(n.id))
            }
          >
            Disconnect agent
          </button>
          <button
            onClick={() =>
              perform("Agent enrollment rotated", () =>
                gateway.rotateEnrollment(n.id),
              )
            }
          >
            Rotate enrollment
          </button>
        </article>
      ))}
    </>
  );
}
export function ConnectorPanel(props: Props) {
  const { gateway } = props.env,
    perform = useOperation(props),
    { providers, networks, connectors } = gateway.snapshot();
  const [vendor, setVendor] = useState<(typeof vendors)[number]>(vendors[0]),
    [template, setTemplate] = useState<string>(catalog[0]),
    [url, setUrl] = useState("https://tools.example.test/mcp"),
    [mode, setMode] = useState<(typeof modes)[number]>(modes[0]),
    [prefix, setPrefix] = useState("Bearer "),
    [provider, setProvider] = useState(""),
    [network, setNetwork] = useState(""),
    [kind, setKind] = useState<"Remote" | "Hosted">("Remote"),
    [connectMs, setConnectMs] = useState("5000"),
    [requestMs, setRequestMs] = useState("60000"),
    [clientId, setClientId] = useState("sample-client"),
    [authorizationUrl, setAuthorizationUrl] = useState(
      "https://login.example.test/authorize",
    ),
    [tokenUrl, setTokenUrl] = useState("https://login.example.test/token"),
    [scopes, setScopes] = useState("tools.read"),
    [actor, setActor] = useState("river");
  return (
    <>
      <h3>External secret providers</h3>
      <label>
        Provider type
        <select
          value={vendor}
          onChange={(e) => setVendor(e.target.value as typeof vendor)}
        >
          {vendors.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          perform("Secret provider registered", () => gateway.register(vendor))
        }
      >
        Register provider
      </button>
      {providers.map((p) => (
        <article key={p.id}>
          <h4>{p.vendor}</h4>
          <p>
            {p.resolutions} synthetic resolutions{" "}
            {p.trust && " · Demo ExternalId " + p.trust}
          </p>
          <button
            onClick={() =>
              perform("Provider sample resolved", () =>
                gateway.testSecretProvider(p.id),
              )
            }
          >
            Test provider
          </button>
          {p.trust && (
            <button
              onClick={() =>
                perform("Provider trust rotated", () =>
                  gateway.rotateTrust(p.id),
                )
              }
            >
              Rotate trust
            </button>
          )}
        </article>
      ))}
      <h3>Connector registry</h3>
      <label>
        Template
        <select value={template} onChange={(e) => setTemplate(e.target.value)}>
          {[...catalog, "Custom remote MCP"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Sample endpoint
        <input value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <label>
        Runtime
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option>Remote</option>
          <option>Hosted</option>
        </select>
      </label>
      <label>
        Authentication mode
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          {modes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Authorization prefix
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
      </label>
      {mode === "Custom OAuth" && (
        <fieldset>
          <legend>Sample OAuth application</legend>
          <label>
            Demo client ID
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </label>
          <label>
            Authorization URL
            <input
              value={authorizationUrl}
              onChange={(e) => setAuthorizationUrl(e.target.value)}
            />
          </label>
          <label>
            Token URL
            <input
              value={tokenUrl}
              onChange={(e) => setTokenUrl(e.target.value)}
            />
          </label>
          <label>
            Scopes
            <input value={scopes} onChange={(e) => setScopes(e.target.value)} />
          </label>
        </fieldset>
      )}
      <details>
        <summary>Connection timeouts</summary>
        <label>
          Connect timeout (ms)
          <input
            type="number"
            value={connectMs}
            onChange={(e) => setConnectMs(e.target.value)}
          />
        </label>
        <label>
          Request timeout (ms)
          <input
            type="number"
            value={requestMs}
            onChange={(e) => setRequestMs(e.target.value)}
          />
        </label>
      </details>
      {mode === "External provider" && (
        <label>
          Registered provider
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="">Choose a provider</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.vendor}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Network binding
        <select value={network} onChange={(e) => setNetwork(e.target.value)}>
          <option value="">Public demo route</option>
          {networks.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          perform("Connector installed", () =>
            gateway.install({
              name: template,
              url,
              kind,
              network,
              provider,
              mode,
              prefix,
              connectMs: Number(connectMs),
              requestMs: Number(requestMs),
              oauth:
                mode === "Custom OAuth"
                  ? {
                      clientId,
                      authorizationUrl,
                      tokenUrl,
                      scopes: scopes.trim().split(/\s+/).filter(Boolean),
                      callback: "",
                    }
                  : undefined,
            }),
          )
        }
      >
        Install connector
      </button>
      {connectors.length > 0 && (
        <button
          onClick={() =>
            props.run(async () => JSON.stringify(await gateway.jwks(), null, 2))
          }
        >
          View public gateway keys
        </button>
      )}
      {connectors.length > 0 && (
        <label>
          Sample caller
          <select value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="river">River</option>
            <option value="morgan">Morgan</option>
          </select>
        </label>
      )}
      {connectors.map((c) =>
        c.url === "https://builtin.example.test/mcp" ? (
          <article key={c.id}>
            <h4>{c.name}</h4>
            <p>Built-in · Default Team vMCP · No credentials needed</p>
            <Link href="/app/mcp">Try Echo and Math</Link>
          </article>
        ) : (
          <article key={c.id}>
            <h4>
              {c.name} ·{" "}
              {c.attached ? "Attached to research vMCP" : "Admin only"}
            </h4>
            <p>
              {c.mode} · {c.kind}
            </p>
            <button
              onClick={() =>
                perform("Connector binding updated", () =>
                  gateway.attach(c.id, !c.attached),
                )
              }
            >
              {c.attached ? "Detach from" : "Attach to"} vMCP
            </button>
            <button
              onClick={() =>
                perform("Synthetic credential connected", () =>
                  gateway.connectUser(c.id, actor),
                )
              }
            >
              Connect sample user
            </button>
            <button
              onClick={() =>
                props.run(async () => {
                  const r = await gateway.invoke(c.id, actor);
                  return (
                    r.route +
                    " · " +
                    r.proof +
                    " · Signed for " +
                    (r.claims.exp - r.claims.iat) +
                    " seconds."
                  );
                })
              }
            >
              Run sample call
            </button>
          </article>
        ),
      )}
    </>
  );
}
