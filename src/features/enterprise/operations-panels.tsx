"use client";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import {
  providers,
  models,
  harnesses,
  endpoints,
  microcents,
} from "@/lib/repositories/model-gateway";
import { hooks } from "@/lib/repositories/hook-ingress";
import { challenge } from "@/lib/repositories/bundle-oauth";
import { managers, rollout } from "@/lib/repositories/rollout-demo";
export { ActivityPanel, CoworkerPanel } from "./operations-views";
export type Ops = Pick<Actions, "org" | "run"> & { env: Environment };
export function InferencePanel({ env, org, run }: Ops) {
  const [id, setId] = useState("research"),
    [provider, setProvider] = useState<(typeof providers)[number]>("OpenAI"),
    [model, setModel] = useState<(typeof models)[number]>("text-small"),
    [budget, setBudget] = useState("1.00"),
    [cap, setCap] = useState(""),
    [advanced, setAdvanced] = useState(
      '{"allowed":["text-small","text-large"],"entire":true,"staging":false,"seat":false,"overrides":{},"agents":[]}',
    ),
    [path, setPath] = useState<(typeof endpoints)[number]>(endpoints[0]),
    [actor, setActor] = useState("morgan"),
    [prompt, setPrompt] = useState("Summarize fictional release notes."),
    [stream, setStream] = useState(false),
    [session, setSession] = useState("research-session"),
    [result, setResult] = useState(""),
    [client, setClient] = useState<(typeof harnesses)[number]>("Claude Code"),
    [os, setOs] = useState<"macOS" | "Windows">("macOS"),
    [manager, setManager] = useState<(typeof managers)[number]>("Jamf"),
    [handle, setHandle] = useState("");
  const llm = env.llm;
  return (
    <>
      <h3>Inference gateway</h3>
      <p>
        Route a synthetic request through a policy and inspect the signed usage
        record. All prices are demo rates.
      </p>
      <label>
        <input
          type="checkbox"
          checked={org.features.llm_gateway_enabled}
          onChange={(e) =>
            run(() => {
              org.features.llm_gateway_enabled = e.target.checked;
              return "Gateway setting updated.";
            }, "LLM gateway updated")
          }
        />
        Enable LLM gateway
      </label>
      <label>
        Load saved policy
        <select
          value=""
          onChange={(e) => {
            const p = llm.list("river").find((x) => x.id === e.target.value);
            if (!p) return;
            setId(p.id);
            setProvider(p.provider);
            setModel(p.defaultModel);
            setBudget(String(p.budget / 1000000));
            setCap(p.cap === null ? "" : String(p.cap / 1000000));
            setAdvanced(
              JSON.stringify(
                {
                  allowed: p.allowed,
                  entire: org.resources[p.resource].entire,
                  staging: p.staging,
                  seat: p.seat,
                  overrides: p.overrides,
                  agents: p.agents,
                },
                null,
                2,
              ),
            );
            setHandle("");
          }}
        >
          <option value="">Choose a policy</option>
          {llm.list("river").map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === "default-engineering"
                ? "Default Engineering LLM Policy"
                : p.id}
            </option>
          ))}
        </select>
      </label>
      <label>
        Policy ID
        <input
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setHandle("");
          }}
        />
      </label>
      <label>
        Provider
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as typeof provider)}
        >
          {providers.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Default model
        <select
          value={model}
          onChange={(e) => setModel(e.target.value as typeof model)}
        >
          {models.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Monthly budget (USD)
        <input value={budget} onChange={(e) => setBudget(e.target.value)} />
      </label>
      <label>
        Default caller cap (USD)
        <input value={cap} onChange={(e) => setCap(e.target.value)} />
      </label>
      <details>
        <summary>Model, seat and access settings</summary>
        <label>
          Policy options (individual caps in micro-cents)
          <textarea
            rows={5}
            value={advanced}
            onChange={(e) => setAdvanced(e.target.value)}
          />
        </label>
        <p>Access → Resource provides user and directory-group grants.</p>
      </details>
      <button
        onClick={() =>
          run(() => {
            llm.save("river", {
              ...JSON.parse(advanced),
              id,
              provider,
              defaultModel: model,
              budget: microcents(budget),
              cap: cap ? microcents(cap) : null,
            });
            return "Policy saved.";
          }, "LLM policy saved")
        }
      >
        Save LLM policy
      </button>
      <h3>Request inspector</h3>
      <label>
        Sample caller
        <select
          value={actor}
          onChange={(e) => {
            setActor(e.target.value);
            setHandle("");
          }}
        >
          <option value="morgan">Morgan</option>
          <option value="river">River</option>
        </select>
      </label>
      <button
        onClick={() =>
          run(async () => {
            await llm.linkSeat(actor);
            return "Synthetic seat linked.";
          }, "Subscription seat linked")
        }
      >
        Link sample Claude seat
      </button>
      <label>
        API operation
        <select
          value={path}
          onChange={(e) => setPath(e.target.value as typeof path)}
        >
          {endpoints.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Session identifier
        <input value={session} onChange={(e) => setSession(e.target.value)} />
      </label>
      <label>
        Sample prompt
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>
      <label>
        <input
          type="checkbox"
          checked={stream}
          onChange={(e) => setStream(e.target.checked)}
        />
        SSE preview
      </label>
      <button
        onClick={() =>
          run(async () => {
            const reply = await llm.infer(
              id,
              actor,
              path,
              { input: prompt, stream },
              { session, harness: client, handle },
            );
            setResult(JSON.stringify(reply, null, 2));
            return "Inference fixture complete.";
          })
        }
      >
        Send sample request
      </button>
      <p>
        Current policy spend · USD {(llm.usage(id) / 1000000).toFixed(6)} ·{" "}
        {(
          (llm.usage(id) /
            Math.max(
              1,
              llm.list("river").find((p) => p.id === id)?.budget ?? 1,
            )) *
          100
        ).toFixed(2)}
        % of budget
      </p>
      <details>
        <summary>Client enrollment and rollout</summary>
        <label>
          Client harness
          <select
            value={client}
            onChange={(e) => setClient(e.target.value as typeof client)}
          >
            {harnesses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Operating system
          <select
            value={os}
            onChange={(e) => setOs(e.target.value as typeof os)}
          >
            <option>macOS</option>
            <option>Windows</option>
          </select>
        </label>
        <label>
          Management platform
          <select
            value={manager}
            onChange={(e) => setManager(e.target.value as typeof manager)}
          >
            {managers.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button
          onClick={() =>
            run(() => {
              setHandle(llm.issue("river", id, actor));
              return "SDK handle attached to the request inspector.";
            }, "SDK fixture issued")
          }
        >
          Issue SDK fixture
        </button>
        <button
          onClick={() =>
            run(async () => {
              const verifier = crypto.randomUUID() + crypto.randomUUID(),
                code = llm.device.begin(id, await challenge(verifier));
              llm.device.approve(code, actor);
              setHandle(await llm.device.exchange(code, verifier));
              return "One-time device code exchanged.";
            }, "Device enrollment")
          }
        >
          Preview device login
        </button>
        <button
          onClick={() =>
            run(() => {
              const preview = rollout(client, org.region, id, os, manager);
              setResult(
                JSON.stringify(preview.config, null, 2) +
                  "\n\n" +
                  preview.script,
              );
              return "Local rollout preview generated.";
            })
          }
        >
          Generate rollout preview
        </button>
      </details>
      {result && <pre>{result}</pre>}
    </>
  );
}
export function MonitorPanel({ env, org, run }: Ops) {
  const [h, setH] = useState("Claude Code"),
    [event, setEvent] = useState("PreToolUse"),
    [key, setKey] = useState(""),
    [session, setSession] = useState("research-session"),
    [text, setText] = useState("Review fictional notes."),
    [tool, setTool] = useState("Read"),
    [interactive, setInteractive] = useState(false),
    [tokens, setTokens] = useState("12"),
    [routed, setRouted] = useState(false);
  return (
    <>
      <h3>Monitor hook ingress</h3>
      <p>{env.hooks.endpoint()} · Local simulation</p>
      <button
        onClick={() =>
          run(() => {
            setKey(env.hooks.rotate("river"));
            return "New org hook fixture ready.";
          }, "Monitor hook key rotated")
        }
      >
        Rotate sample hook key
      </button>
      <label>
        Harness
        <select
          value={h}
          onChange={(e) => {
            setH(e.target.value);
            setEvent(Object.keys(hooks[e.target.value])[0]);
          }}
        >
          {Object.keys(hooks).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Hook event
        <select value={event} onChange={(e) => setEvent(e.target.value)}>
          {Object.keys(hooks[h]).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Session identifier
        <input value={session} onChange={(e) => setSession(e.target.value)} />
      </label>
      <label>
        Tool name
        <input value={tool} onChange={(e) => setTool(e.target.value)} />
      </label>
      <label>
        Sample hook content
        <textarea value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label>
        Client-reported tokens
        <input
          type="number"
          value={tokens}
          onChange={(e) => setTokens(e.target.value)}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={interactive}
          onChange={(e) => setInteractive(e.target.checked)}
        />
        Interactive pre-tool prompt
      </label>
      <label>
        <input
          type="checkbox"
          checked={routed}
          onChange={(e) => setRouted(e.target.checked)}
        />
        Gateway-routed session
      </label>
      <button
        onClick={() =>
          run(async () =>
            JSON.stringify(
              await env.hooks.receive(
                "morgan",
                org.region,
                { PATCH_ORG_KEY: key },
                {
                  harness: h,
                  event,
                  session,
                  tool,
                  text,
                  interactive,
                  reportedTokens: Number(tokens),
                  routed,
                },
              ),
              null,
              2,
            ),
          )
        }
      >
        Replay hook
      </button>
    </>
  );
}
