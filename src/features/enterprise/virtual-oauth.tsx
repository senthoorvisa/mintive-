"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import { challenge } from "@/lib/repositories/bundle-oauth";
export function OAuthPreview({
  env,
  run,
  slug,
  actor,
}: RuntimeProps & { slug: string; actor: string }) {
  const o = env.virtual.oauth(slug),
    s = o.status(),
    [chosen, choose] = useState(""),
    [grant, setGrant] = useState<{ access: string; refresh: string } | null>(
      null,
    ),
    id = chosen || s.clients[0] || "",
    redirect = "demo://client/callback";
  return (
    <details>
      <summary>Interactive OAuth simulation</summary>
      <p>
        Preview registration, PKCE and rotating grants for this virtual MCP and
        sample member.
      </p>
      <button
        onClick={() =>
          run(() =>
            JSON.stringify(
              { authorization: o.discovery(), protectedResource: o.resource() },
              null,
              2,
            ),
          )
        }
      >
        Inspect discovery
      </button>
      <button
        onClick={() =>
          run(() => {
            choose(o.register(redirect));
            setGrant(null);
            return "Sample client registered.";
          }, "Demo client registered")
        }
      >
        Register demo client
      </button>
      {s.clients.length > 0 && (
        <>
          <label>
            Registered client
            <select
              value={id}
              onChange={(e) => {
                choose(e.target.value);
                setGrant(null);
              }}
            >
              {s.clients.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {actor === "river" && (
            <button
              onClick={() =>
                run(() => {
                  env.virtual.setLock(slug, s.lock ? "" : id, actor);
                  return "Client lock updated.";
                }, "OAuth client policy updated")
              }
            >
              {s.lock ? "Remove client lock" : "Lock to selected client"}
            </button>
          )}
          <button
            onClick={() =>
              run(async () => {
                const verifier = crypto.randomUUID() + crypto.randomUUID();
                const code = o.authorize(
                  id,
                  redirect,
                  actor,
                  await challenge(verifier),
                  "S256",
                );
                setGrant(await o.exchange(code, id, redirect, verifier));
                return "Demo authorization code exchanged once.";
              })
            }
          >
            Run PKCE exchange
          </button>
          {grant && (
            <button
              onClick={() =>
                run(() => {
                  setGrant(o.rotate(grant.refresh, id));
                  return "Demo refresh grant rotated.";
                })
              }
            >
              Rotate demo grant
            </button>
          )}
        </>
      )}
    </details>
  );
}
