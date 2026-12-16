"use client";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import { hostedSpec } from "@/types/hosted-demo";
export { BundlePanel } from "./virtual-panel";
export type RuntimeProps = { env: Environment; run: Actions["run"] };
export function HostedPanel({ env, run }: RuntimeProps) {
  const h = env.virtual.hosted;
  const installed = env.gateway
    .snapshot()
    .connectors.filter((c) => c.kind === "Hosted");
  const [selected, select] = useState(""),
    [text, setText] = useState(() =>
      JSON.stringify(
        hostedSpec.parse({
          source: "CLI bundle",
          artifact: "research-demo",
          transport: "stdio",
          personalEnv: ["SAMPLE_TOKEN"],
        }),
        null,
        2,
      ),
    ),
    [link, setLink] = useState(""),
    [recipient, setRecipient] = useState("morgan"),
    [slot, setSlot] = useState("");
  const id = selected || installed[0]?.id || "",
    s = id && h.has(id) ? h.inspect(id) : null,
    r = s?.revisions.find((r) => r.number === s.live),
    slots = r ? [...r.spec.globalEnv, ...r.spec.personalEnv] : [];
  return (
    <>
      <h3>Hosted runtime</h3>
      <p>
        Stage a deployment descriptor and preview health checks before switching
        the serving revision. Startup commands, package references and images
        are simulated.
      </p>
      <label>
        Hosted connector
        <select
          value={id}
          onChange={(e) => {
            select(e.target.value);
            setLink("");
            setSlot("");
          }}
        >
          {installed.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          run(() => {
            select(
              env.gateway.install({
                name: "Research runtime " + (installed.length + 1),
                kind: "Hosted",
                url: "https://research.example.test/mcp",
                mode: "Shared API key",
              }),
            );
            setLink("");
            return "Hosted connector added.";
          }, "Hosted connector created")
        }
      >
        Add sample hosted connector
      </button>
      <label>
        Deployment descriptor
        <textarea
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p>
        Generate a descriptor locally with{" "}
        <code>
          npm run --silent hosted:demo -- --artifact research-demo
          --per-user-env SAMPLE_TOKEN
        </code>
      </p>
      <button
        disabled={!id}
        onClick={() =>
          run(() => {
            h.stage(id, JSON.parse(text));
            return "Revision staged.";
          }, "Hosted revision staged")
        }
      >
        Stage revision
      </button>
      {s && (
        <>
          <p>Serving revision · {s.live || "None"}</p>
          {s.revisions.map((r) => (
            <article key={r.number}>
              <strong>Revision {r.number}</strong> · {r.spec.source} ·{" "}
              {r.spec.transport} · {r.spec.replicas} warm replicas
              {s.healthy.includes(r.number) ? (
                <button
                  disabled={s.live === r.number}
                  onClick={() =>
                    run(() => {
                      h.rollback(id, r.number);
                      return "Revision restored.";
                    }, "Hosted rollback")
                  }
                >
                  Restore revision {r.number}
                </button>
              ) : (
                r.number === s.revisions.length &&
                [true, false].map((ok) => (
                  <button
                    key={String(ok)}
                    onClick={() =>
                      run(async () => {
                        await h.check(id, r.number, ok);
                        return ok
                          ? "Healthy revision serving."
                          : "Health check failed.";
                      }, "Hosted health check")
                    }
                  >
                    {ok ? "Pass" : "Fail"} health check
                  </button>
                ))
              )}
            </article>
          ))}
          <button
            disabled={!s.live}
            onClick={() =>
              run(() => {
                h.restart(id);
                return "Serving revision restarted.";
              }, "Hosted restart")
            }
          >
            Restart revision
          </button>
          <details>
            <summary>Runtime log</summary>
            {s.logs.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </details>
        </>
      )}
      {slots.length > 0 && (
        <>
          <h3>One-time sample submission</h3>
          <label>
            Environment name
            <select
              value={slot || slots[0]}
              onChange={(e) => setSlot(e.target.value)}
            >
              {slots.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Demo recipient
            <select
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            >
              <option value="morgan">Morgan</option>
              <option value="river">River</option>
            </select>
          </label>
          <button
            onClick={() =>
              run(() => {
                setLink(h.submission(id, slot || slots[0], recipient));
                return "Submission link ready for ten minutes.";
              }, "Submission link created")
            }
          >
            Create submission link
          </button>
          {link && (
            <a
              href={"/app/settings" + link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open one-time submission form
            </a>
          )}
        </>
      )}
    </>
  );
}
