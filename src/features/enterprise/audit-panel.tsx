"use client";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import { destinations, eventKinds } from "@/lib/repositories/audit-demo";
import { verifyAuditRecordOffline } from "@/lib/security/signed-record";
import { exportFile } from "@/lib/repositories/export-preview";
function download(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
export function AuditPanel({
  env,
  org,
  run,
}: Pick<Actions, "org" | "run"> & { env: Environment }) {
  const a = env.audit,
    s = a.snapshot();
  const [kind, setKind] = useState<string>(eventKinds[0]),
    [reader, setReader] = useState("river"),
    [days, setDays] = useState(String(s.retentionDays));
  function change(event: string, apply: () => void) {
    run(async () => {
      apply();
      await a.ingest(event, "river");
      return event + ".";
    });
  }
  return (
    <>
      <h3>Signed audit log</h3>
      <p>
        Capture-time content policy ·{" "}
        {org.features.zdr_enabled
          ? "Zero data retention enabled"
          : "Standard capture"}
      </p>
      <label>
        <input
          type="checkbox"
          checked={s.logging}
          onChange={(e) =>
            change("Content logging updated", () =>
              a.setLogging(e.target.checked),
            )
          }
        />
        Include synthetic content
      </label>
      <label>
        Retention in days
        <input
          type="number"
          min="1"
          max="365"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </label>
      <button
        onClick={() =>
          change("Retention updated", () => a.configureRetention(Number(days)))
        }
      >
        Apply retention
      </button>
      <label>
        Sample event
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {eventKinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          run(async () => {
            await a.ingest(kind, "morgan");
            return "Sample event signed.";
          })
        }
      >
        Capture sample event
      </button>
      <label>
        Read log as
        <select value={reader} onChange={(e) => setReader(e.target.value)}>
          <option value="river">River</option>
          <option value="morgan">Morgan</option>
        </select>
      </label>
      {a
        .read(reader)
        .slice(-10)
        .reverse()
        .map((r) => (
          <details key={r.id}>
            <summary>
              {r.event} · {r.actor}
            </summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {JSON.stringify(r, null, 2)}
            </pre>
          </details>
        ))}
      <button
        onClick={() =>
          run(async () => {
            const b = await a.bundle(reader);
            if (!b.records.length) return "Capture an event first.";
            const valid = await Promise.all(
              b.records.map((r) => verifyAuditRecordOffline(r, b.publicKeyPem)),
            );
            return valid.every(Boolean)
              ? valid.length + " signatures verified."
              : "Verification failed.";
          })
        }
      >
        Verify signatures
      </button>
      <button
        onClick={() =>
          run(async () => {
            const bundle = await a.bundle(reader);
            download(
              new Blob([JSON.stringify(bundle, null, 2)], {
                type: "application/json",
              }),
              "tracefold-demo-audit.json",
            );
            return "Audit bundle downloaded.";
          })
        }
      >
        Download signed bundle
      </button>
      <h3>Simulated export destinations</h3>
      <p>
        {s.pending} pending · {s.retries} waiting to retry
      </p>
      {destinations.map((d) => (
        <article key={d}>
          <label>
            <input
              type="checkbox"
              checked={s.enabled.includes(d)}
              onChange={(e) =>
                change("Export configuration updated", () =>
                  a.configure(d, e.target.checked),
                )
              }
            />
            {d}
          </label>
          <label>
            <input
              type="checkbox"
              checked={!a.testDestination(d)}
              onChange={(e) =>
                change("Destination availability updated", () =>
                  a.setFailure(d, e.target.checked),
                )
              }
            />
            Simulate outage
          </label>
          <p>
            {s.delivered
              .filter((x) => x.target === d)
              .reduce((n, x) => n + x.count, 0)}{" "}
            exported records
          </p>
          <button
            onClick={() =>
              run(async () => {
                const records = a.exported(reader, d);
                if (!records.length) return "No delivered records yet.";
                download(
                  await exportFile(d, records),
                  "tracefold-" +
                    d.replaceAll(" ", "-") +
                    (d === "Amazon S3"
                      ? ".jsonl.gz"
                      : d === "Splunk HEC"
                        ? ".jsonl"
                        : ".json"),
                );
                return "Local export downloaded.";
              })
            }
          >
            Download {d} preview
          </button>
        </article>
      ))}
      <button
        onClick={() =>
          run(async () => {
            env.advance();
            await a.tick();
            return "Local export queue processed.";
          })
        }
      >
        Advance five minutes and process exports
      </button>
    </>
  );
}
