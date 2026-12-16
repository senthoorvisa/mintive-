"use client";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import { providers } from "@/lib/demo-data/organizations";
import {
  discover,
  registerDomain,
  verifyDomain,
} from "@/lib/repositories/enterprise-demo";
import { sampleCallback, previewCallback } from "@/lib/security/demo-identity";

export function IdentityPanel({ org, all, run }: Actions) {
  const [domain, setDomain] = useState(org.id.toLowerCase() + ".test"),
    [dns, setDns] = useState(""),
    [email, setEmail] = useState("morgan@" + org.id.toLowerCase() + ".test");
  return (
    <>
      <h3>Domain ownership</h3>
      <label>
        Fictional domain
        <input value={domain} onChange={(e) => setDomain(e.target.value)} />
      </label>
      <button
        onClick={() =>
          run(() => {
            registerDomain(org, domain);
            return "TXT challenge created.";
          }, "TXT challenge created")
        }
      >
        Register domain
      </button>
      {org.domains.map((d) => (
        <article key={d.name}>
          <strong>{d.name}</strong> · {d.verified ? "Verified" : "Pending"}
          <code>{d.challenge}</code>
          <button onClick={() => setDns(d.challenge)}>Use sample TXT</button>
          <button
            onClick={() =>
              run(() => {
                verifyDomain(org, all, d.name, dns);
                return "Sample TXT verified.";
              }, "Sample TXT verified")
            }
          >
            Verify TXT
          </button>
          <button
            onClick={() =>
              run(() => {
                org.domains = org.domains.filter((x) => x !== d);
                return "Domain removed.";
              }, "Domain removed")
            }
          >
            Remove domain
          </button>
        </article>
      ))}
      <label>
        Simulated TXT response
        <input value={dns} onChange={(e) => setDns(e.target.value)} />
      </label>
      <h3>Sign-in discovery</h3>
      <label>
        Provider
        <select
          value={org.provider}
          onChange={(e) =>
            run(() => {
              org.provider = e.target.value;
              return "Provider updated.";
            }, "Provider updated")
          }
        >
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        Protocol
        <select
          value={org.protocol}
          onChange={(e) =>
            run(() => {
              org.protocol = e.target.value === "SAML" ? "SAML" : "OIDC";
              return "Protocol updated.";
            }, "Protocol updated")
          }
        >
          <option value="SAML">SAML 2.0</option>
          <option>OIDC</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={org.enforce}
          onChange={(e) =>
            run(() => {
              org.enforce = e.target.checked;
              return "SSO policy updated.";
            }, "SSO policy updated")
          }
        />
        Require enterprise SSO
      </label>
      <label>
        Sample email
        <input value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <button onClick={() => run(() => discover(org, all, email))}>
        Preview sign-in route
      </button>
      <button
        onClick={() =>
          run(() => {
            const now = Date.now(),
              s = previewCallback(
                org,
                all,
                email.split("@")[0],
                email,
                sampleCallback(org, now),
                now,
              );
            org.members.find((m) => m.id === s.user_id)!.artifacts.sessions++;
            return (
              "Simulated session · " +
              s.org_id +
              " / " +
              s.user_id +
              " / version " +
              s.session_version
            );
          }, "Session created")
        }
      >
        Simulate callback
      </button>
    </>
  );
}
export function DirectoryPanel({
  org,
  run,
  env,
}: Actions & { env: Environment }) {
  const [user, setUser] = useState("morgan"),
    [fixture, setFixture] = useState("eng"),
    [filter, setFilter] = useState("");
  async function request(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body: Parameters<typeof env.scim.request>[4] = {},
    query = "",
  ) {
    const token = await env.directoryToken();
    const reply = await env.scim.request(
      org,
      token,
      method,
      "/scim/v2/" + path,
      body,
      query,
    );
    if (method !== "GET" && reply.status < 300)
      await env.audit.ingest("Directory " + method, "river");
    return reply.status + " · " + JSON.stringify(reply.body);
  }
  const m = org.members.find((m) => m.id === user);
  return (
    <>
      <h3>Directory sync</h3>
      <p>
        Replay a synthetic provider event against this organization’s in-memory
        SCIM adapter.
      </p>
      <select
        aria-label="Directory event"
        value={fixture}
        onChange={(e) => setFixture(e.target.value)}
      >
        <option value="eng">Engineering group sync</option>
        <option value="new">Provision Casey</option>
      </select>
      <button
        onClick={() =>
          run(() =>
            fixture === "new"
              ? request("POST", "Users", {
                  externalId: "casey",
                  userName: "Casey",
                })
              : org.groups.some((g) => g.id === "Engineering")
                ? request("PATCH", "Groups/Engineering", {
                    Operations: [
                      {
                        op: "replace",
                        path: "members",
                        value: [{ value: "morgan" }],
                      },
                    ],
                  })
                : request("POST", "Groups", {
                    externalId: "Engineering",
                    displayName: "Engineering",
                    members: [{ value: "morgan" }],
                  }),
          )
        }
      >
        Replay sync event
      </button>
      <button
        onClick={() =>
          run(async () => {
            await env.directoryToken(true);
            return "Simulated directory token rotated.";
          }, "Simulated directory token rotated")
        }
      >
        Rotate demo token
      </button>
      <label>
        Directory filter
        <input
          placeholder={'userName eq "Morgan"'}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <button onClick={() => run(() => request("GET", "Users", {}, filter))}>
        Query users
      </button>
      <label>
        Directory member
        <select value={user} onChange={(e) => setUser(e.target.value)}>
          {org.members.map((m) => (
            <option value={m.id} key={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      {m && (
        <p>
          {m.status} · Session version {m.version} · {m.artifacts.sessions}{" "}
          sessions · {m.artifacts.tokens} MCP tokens · {m.artifacts.credentials}{" "}
          upstream references
        </p>
      )}
      <button
        onClick={() =>
          run(() =>
            request("PATCH", "Users/" + user, {
              Operations: [
                {
                  op: "replace",
                  path: "active",
                  value: m?.status !== "active",
                },
              ],
            }),
          )
        }
      >
        {m?.status === "active" ? "Suspend" : "Activate"} member
      </button>
      <button onClick={() => run(() => request("DELETE", "Users/" + user))}>
        Deprovision member
      </button>
    </>
  );
}
