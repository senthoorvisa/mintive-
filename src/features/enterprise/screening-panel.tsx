"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import {
  modes,
  samples,
  type Sample,
  type Direction,
} from "@/lib/repositories/screening-demo";
export function ScreeningPanel({ env, run }: RuntimeProps) {
  const g = env.virtual.governance,
    s = g.guard,
    connectors = env.gateway.snapshot().connectors;
  const [selected, choose] = useState(""),
    [tool, setTool] = useState("release__read"),
    [direction, setDirection] = useState<Direction>("Request"),
    [sample, setSample] = useState<Sample>("injection"),
    [secondary, setSecondary] = useState<"confirmed" | "dismissed" | "timeout">(
      "confirmed",
    ),
    [entity, setEntity] = useState("EMAIL_ADDRESS"),
    [period, setPeriod] = useState("7d"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [reason, setReason] = useState(""),
    [tab, setTab] = useState("To review");
  const c = selected || connectors[0]?.id || "fixture",
    now = env.now(),
    start =
      period === "custom"
        ? from
          ? Date.parse(from)
          : 0
        : now - ({ "24h": 1, "7d": 7, "30d": 30 }[period] ?? 7) * 86400000;
  const view = s.view(
    start,
    period === "custom" && to ? Date.parse(to) + 86400000 - 1 : now,
  );
  const review = (ids: string[]) =>
    [true, false].map((benign) => (
      <button
        key={String(benign)}
        onClick={() =>
          run(async () => {
            await s.triage(
              "river",
              ids,
              benign ? "benign" : "malicious",
              reason,
            );
            return "Decision recorded.";
          })
        }
      >
        {benign ? "Mark benign" : "Mark malicious"}
      </button>
    ));
  return (
    <>
      <h3>Patch Guard screening</h3>
      <p>
        Replay labeled fixtures to compare request and response decisions.
        Findings retain entity types and confidence bands.
      </p>
      <label>
        Organization mode
        <select
          value={s.mode()}
          onChange={(e) =>
            run(() => {
              s.setMode("river", e.target.value as (typeof modes)[number]);
              return "Default mode updated.";
            }, "Screening policy updated")
          }
        >
          {modes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Connector
        <select value={c} onChange={(e) => choose(e.target.value)}>
          <option value="fixture">Screening fixture</option>
          {connectors.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tool name
        <input value={tool} onChange={(e) => setTool(e.target.value)} />
      </label>
      <label>
        Direction
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as Direction)}
        >
          <option>Request</option>
          <option>Response</option>
        </select>
      </label>
      <label>
        Directional override
        <select
          key={c + direction}
          value={s.getOverride(c, direction)}
          onChange={(e) =>
            run(() => {
              s.override(
                "river",
                c,
                direction,
                e.target.value as (typeof modes)[number] | "inherit",
              );
              return "Override updated.";
            }, "Screening override updated")
          }
        >
          {["inherit", ...modes].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Labeled sample
        <select
          value={sample}
          onChange={(e) => setSample(e.target.value as Sample)}
        >
          {Object.keys(samples).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Secondary fixture
        <select
          value={secondary}
          onChange={(e) => setSecondary(e.target.value as typeof secondary)}
        >
          <option>confirmed</option>
          <option>dismissed</option>
          <option>timeout</option>
        </select>
      </label>
      <button
        onClick={() =>
          run(() => s.screen(c, tool, direction, sample, "river", secondary))
        }
      >
        Screen sample
      </button>
      <button
        onClick={() =>
          run(() => {
            g.fixture("river", c, {
              request: direction === "Request" ? sample : "clean",
              response: direction === "Response" ? sample : "clean",
              secondary,
              middleware: "clean",
            });
            return "Connector calls now use this fixture.";
          }, "Gateway fixture updated")
        }
      >
        Apply fixture to gateway calls
      </button>
      <details>
        <summary>Response entity ignores</summary>
        <label>
          Entity type
          <select value={entity} onChange={(e) => setEntity(e.target.value)}>
            {[
              "EMAIL_ADDRESS",
              "PHONE_NUMBER",
              "SSN",
              "PAYMENT_CARD",
              "API_KEY",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {[true, false].map((on) => (
          <button
            key={String(on)}
            onClick={() =>
              run(async () => {
                await s.ignore("river", c, tool, entity, on);
                return "Response ignore updated.";
              })
            }
          >
            {on ? "Add" : "Remove"} ignore
          </button>
        ))}
      </details>
      <h3>Review queue</h3>
      <label>
        Period
        <select value={period} onChange={(e) => setPeriod(e.target.value)}>
          {["24h", "7d", "30d", "custom"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {period === "custom" && (
        <>
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </>
      )}
      {["To review", "Overview"].map((x) => (
        <button key={x} aria-pressed={x === tab} onClick={() => setTab(x)}>
          {x}
        </button>
      ))}
      {tab === "To review" ? (
        <>
          <label>
            Review rationale
            <input
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {!view.groups.length && (
            <p>No open injection findings in this period.</p>
          )}
          {view.groups.map((group) => (
            <article key={group[0].id}>
              <strong>{group[0].tool}</strong> · {group.length} open{" "}
              {review(group.map((f) => f.id))}
              <details>
                <summary>Individual findings</summary>
                {group.map((f) => (
                  <p key={f.id}>
                    {f.direction} · {f.decision} {review([f.id])}
                  </p>
                ))}
              </details>
            </article>
          ))}
        </>
      ) : (
        <>
          <p>{view.records.length} findings in this period</p>
          {view.records.map((f) => (
            <p key={f.id}>
              {f.direction} · {f.tool} · {f.category} · {f.entity} ·{" "}
              {f.decision} · {f.status}
            </p>
          ))}
        </>
      )}
    </>
  );
}
