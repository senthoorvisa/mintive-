"use client";
import { useEffect, useState } from "react";
import type { Environment } from "./control-plane";
export function SubmissionWindow({
  environments,
}: {
  environments: Environment[];
}) {
  const [link, setLink] = useState(""),
    [actor, setActor] = useState("morgan"),
    [status, setStatus] = useState("");
  const channelName = "tracefold-hosted-submission-v1";
  useEffect(() => {
    function read() {
      setLink(
        /^#submission=[\da-f-]{36}$/.test(location.hash) ? location.hash : "",
      );
    }
    read();
    window.addEventListener("hashchange", read);
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = async ({ data }) => {
      if (
        data?.type !== "submit" ||
        typeof data.link !== "string" ||
        typeof data.actor !== "string"
      )
        return;
      for (const e of environments) {
        if (!e.virtual.hosted.ownsLink(data.link)) continue;
        try {
          e.virtual.hosted.submit(data.link, data.actor);
          await e.audit.ingest("Sample environment submitted", data.actor);
          channel.postMessage({
            type: "reply",
            request: data.request,
            ok: true,
          });
        } catch {
          channel.postMessage({
            type: "reply",
            request: data.request,
            ok: false,
          });
        }
        break;
      }
    };
    return () => {
      window.removeEventListener("hashchange", read);
      channel.close();
    };
  }, [environments]);
  async function submit() {
    const channel = new BroadcastChannel(channelName);
    const request = crypto.randomUUID();
    setStatus("Checking the issuing session…");
    const timer = setTimeout(() => {
      channel.close();
      setStatus(
        "The issuing session is unavailable or the link was already used.",
      );
    }, 3000);
    channel.onmessage = ({ data }) => {
      if (data?.type !== "reply" || data.request !== request) return;
      clearTimeout(timer);
      channel.close();
      setStatus(
        data.ok
          ? "Synthetic environment value submitted."
          : "Submission rejected for this member or revision.",
      );
    };
    channel.postMessage({ type: "submit", link, actor, request });
  }
  return link ? (
    <section className="enterprise ui-panel">
      <h2>Demo environment submission</h2>
      <p>
        Keep the issuing Settings page open. This form generates a synthetic
        value for the selected sample member.
      </p>
      <label>
        Submitting member
        <select value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="morgan">Morgan</option>
          <option value="river">River</option>
        </select>
      </label>
      <button onClick={submit}>Submit generated fixture</button>
      <output role="status">{status}</output>
    </section>
  ) : null;
}
