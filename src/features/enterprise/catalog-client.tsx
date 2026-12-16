"use client";
import type { catalogRuntime } from "@/lib/repositories/catalog-runtime";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/overlays";
type Runtime = ReturnType<typeof catalogRuntime>;
export type Snapshot = ReturnType<Runtime["snapshot"]>;
export type Plugin = ReturnType<Runtime["plugins"]>[number];
export type Controls = {
  data: Snapshot;
  act: (job: () => Promise<string>) => void;
};
export async function call(
  path: string,
  body?: unknown,
  onStep?: (text: string) => void,
) {
  let org = "Atlas";
  try {
    org = sessionStorage.getItem("demo.catalog.org") || org;
  } catch {}
  const headers = { "x-demo-org": org };
  const response = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store", headers },
  );
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const reader = response
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();
    let pending = "",
      log = "",
      result;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      const frames = pending.split("\n\n");
      pending = frames.pop()!;
      for (const frame of frames) {
        const [kind, line] = frame.split("\n"),
          payload = JSON.parse(line.slice(6));
        if (payload.error) throw Error(payload.error);
        if (kind === "event: complete") result = payload;
        else {
          log += payload.delta ?? payload.step + "\n";
          onStep?.(log);
        }
      }
    }
    return result;
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

export const action = (name: string, body: unknown) =>
  call("workspace/" + name, body);
export const Feedback = createContext({ busy: false, message: "" });
export function Modal({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { busy, message } = useContext(Feedback);
  return (
    <Dialog title={title} trigger={<button>{title}</button>}>
      <div className="enterprise">
        <fieldset disabled={busy}>{children}</fieldset>
        <output role="status">{message}</output>
      </div>
    </Dialog>
  );
}
export function Copy({ text }: { text: string }) {
  const [status, set] = useState("Copy");
  return (
    <>
      <pre className="text-xs">{text}</pre>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set("Copied");
          } catch {
            set("Select text above to copy");
          }
        }}
      >
        {status}
      </button>
    </>
  );
}
export function toggle(list: string[], key: string) {
  return list.includes(key) ? list.filter((v) => v !== key) : [...list, key];
}
export const providers: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  bedrock: "AWS Bedrock",
  fireworks: "Fireworks",
  openrouter: "OpenRouter",
  openai_compatible: "Custom OpenAI-Compatible",
  "claude-seat": "Claude Subscription Seat",
};
export function Approval({
  id,
  act,
  done,
}: {
  id: string;
  act: Controls["act"];
  done: (ok: boolean) => void;
}) {
  return (
    <article>
      <p>Single-use approval · {id.slice(0, 8)}</p>
      {[true, false].map((allow) => (
        <button
          key={String(allow)}
          onClick={() =>
            act(async () => {
              await action("decide", { id, allow });
              done(allow);
              return allow
                ? "Approved for one matching call."
                : "Request denied.";
            })
          }
        >
          {allow ? "Approve" : "Deny"}
        </button>
      ))}
    </article>
  );
}
