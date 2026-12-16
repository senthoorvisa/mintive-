"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import { issuers } from "@/lib/repositories/agent-principals";
export function Workloads({ env, run }: RuntimeProps) {
  const v = env.virtual,
    a = v.governance.agents;
  const [name, setName] = useState("Release assistant"),
    [selected, select] = useState(""),
    [method, setMethod] = useState("Bearer"),
    [provider, setProvider] = useState<(typeof issuers)[number]>(issuers[2]),
    [handle, setHandle] = useState(""),
    [shown, show] = useState(""),
    [expiry, setExpiry] = useState("3600");
  const list = a.list(),
    agent = list.find((x) => x.id === selected) ?? list[0],
    trust = {
      issuer: provider,
      audience: "tracefold-demo",
      claims: { repository: "sample/project" },
    };
  return (
    <>
      <h3>Workload identities</h3>
      <p>
        Each workload gets a dedicated virtual MCP and its own audit actor. All
        credential handles are local fixtures.
      </p>
      <label>
        Workload name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button
        onClick={() =>
          run(() => {
            const w = v.createAgent("river", name);
            const id = env.gateway.install({
              name: "Release notes",
              mode: "Shared API key",
              url: "https://release.example.test",
            });
            v.attach(w.slug, id, "release", "river");
            v.publish(
              id,
              {
                instructions: "Read demo notes.",
                tools: [
                  {
                    name: "read",
                    description: "Read synthetic release notes.",
                    inputSchema: { type: "object" },
                  },
                ],
              },
              "river",
            );
            select(w.id);
            setHandle("");
            show("");
            return "Dedicated virtual MCP created.";
          }, "Workload created")
        }
      >
        Create workload
      </button>
      {agent && (
        <>
          <label>
            Workload
            <select
              value={agent.id}
              onChange={(e) => {
                select(e.target.value);
                setHandle("");
                show("");
              }}
            >
              {list.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            {agent.id} · {agent.active ? "Active" : "Inactive"} · {agent.bundle}
          </p>
          <label>
            Authentication preview
            <select
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                show("");
              }}
            >
              {["Bearer", "M2M", "WIF"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          {method === "Bearer" && (
            <label>
              Lifetime in seconds (optional)
              <input
                type="number"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </label>
          )}
          {method === "WIF" && (
            <label>
              Fixture issuer
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as typeof provider)}
              >
                {issuers.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          )}
          <button
            disabled={!agent.active}
            onClick={() =>
              run(async () => {
                let token;
                if (method === "Bearer")
                  token = await a.issueBearer(
                    agent.id,
                    expiry ? Number(expiry) : undefined,
                  );
                else if (method === "M2M") {
                  const secret = await a.issueClient(agent.id);
                  token = await a.exchange(agent.id, secret);
                } else {
                  a.trust(agent.id, trust);
                  token = await a.federate(agent.id, await a.assertion(trust));
                }
                setHandle(token);
                show(token);
                return "Demo handle issued.";
              }, "Workload grant issued")
            }
          >
            Issue sample handle
          </button>
          {shown && (
            <details open>
              <summary>One-time display</summary>
              <code>{shown}</code>
              <button onClick={() => show("")}>Hide handle</button>
            </details>
          )}
          <button
            onClick={() =>
              run(async () => {
                const r = await v.call(
                  agent.bundle,
                  agent.id,
                  "release__read",
                  {},
                  "",
                  handle,
                );
                return JSON.stringify(r);
              })
            }
          >
            Run workload call
          </button>
          <button
            onClick={() =>
              run(async () => {
                a.revoke(agent.id);
                const token = await a.issueBearer(agent.id);
                setHandle(token);
                show(token);
                return "Previous handles revoked.";
              }, "Workload grant rotated")
            }
          >
            Rotate bearer fixture
          </button>
          <button
            onClick={() =>
              run(() => {
                a.setActive(agent.id, !agent.active);
                show("");
                return "Workload status updated.";
              }, "Workload status updated")
            }
          >
            {agent.active ? "Deactivate" : "Reactivate"} workload
          </button>
        </>
      )}
    </>
  );
}
