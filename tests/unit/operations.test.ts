import { expect, it } from "vitest";
import { createSession } from "@/lib/repositories/enterprise-session";
import {
  microcents,
  providers,
  harnesses,
} from "@/lib/repositories/model-gateway";
import { challenge } from "@/lib/repositories/bundle-oauth";
import { rollout } from "@/lib/repositories/rollout-demo";
import { exportFile } from "@/lib/repositories/export-preview";
const policy = {
  id: "desk",
  provider: "OpenAI",
  allowed: ["text-small"],
  defaultModel: "text-small",
  budget: 1000,
  entire: true,
};
const context = { session: "test-session", harness: "Codex" as const };
function setup() {
  const { tenants, environments } = createSession(),
    org = tenants[0],
    e = environments[0];
  org.features.llm_gateway_enabled = true;
  e.llm.save("river", policy);
  return { org, e, llm: e.llm };
}
it("reserves the last micro-cent budget atomically and enforces individual caps", async () => {
  const { llm } = setup();
  expect(microcents("0.000034")).toBe(34);
  expect(() => microcents("0.0000009")).toThrow();
  llm.save("river", { ...policy, budget: 34 });
  const call = () =>
    llm.infer("desk", "morgan", "/v1/responses", { input: "note" }, context);
  const results = await Promise.allSettled([call(), call()]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(llm.usage("desk")).toBe(34);
  llm.save("river", { ...policy, cap: 100, overrides: { morgan: 34 } });
  await expect(call()).rejects.toThrow(/budget/);
  expect(() => llm.issue("morgan", "desk", "morgan")).toThrow();
});
it("routes all provider fixtures, gates seats and access, aborts streams and exports sanitized traces", async () => {
  const { org, e, llm } = setup();
  org.features.zdr_enabled = true;
  e.audit.configure("OpenTelemetry", true);
  for (const provider of providers) {
    llm.save("river", { ...policy, provider });
    const result = await llm.infer(
      "desk",
      "morgan",
      "/v1/chat/completions",
      { messages: [{ role: "user", content: "fictional note" }] },
      context,
    );
    expect(result).toHaveProperty("choices");
  }
  llm.save("river", { ...policy, provider: "Anthropic", seat: true });
  const c = new AbortController(),
    call = () =>
      llm.infer(
        "desk",
        "morgan",
        "/v1/messages",
        { input: "fictional note", stream: true },
        { ...context, signal: c.signal },
      );
  await expect(call()).rejects.toThrow(/seat/);
  await llm.linkSeat("morgan");
  const preview = await call();
  if (!("read" in preview)) throw Error("Expected stream");
  const stream = preview.read();
  expect((await stream.next()).value).toContain("message_start");
  c.abort();
  await expect(stream.next()).rejects.toThrow();
  await expect(call()).rejects.toThrow();
  await e.audit.tick();
  const exported = await exportFile(
    "OpenTelemetry",
    e.audit.exported("river", "OpenTelemetry"),
  );
  const text = await exported.text();
  expect(text).toContain("gen_ai.usage.input_tokens");
  expect(text).not.toContain("fictional note");
  llm.save("river", { ...policy, staging: true });
  await expect(
    llm.infer("desk", "morgan", "/v1/models", {}, context),
  ).rejects.toThrow();
  org.features.llm_gateway_enabled = false;
  await expect(
    llm.infer("desk", "river", "/v1/models", {}, context),
  ).rejects.toThrow();
});
it("checks device grants once, rotates hook keys, and separates correlated telemetry from inference cost", async () => {
  const { org, e, llm } = setup();
  const verifier = "a".repeat(48),
    code = llm.device.begin("desk", await challenge(verifier));
  llm.device.approve(code, "morgan");
  const handle = await llm.device.exchange(code, verifier);
  await expect(llm.device.exchange(code, verifier)).rejects.toThrow();
  await llm.infer(
    "desk",
    "river",
    "/v1/responses",
    { input: "sample" },
    { ...context, handle },
  );
  const old = e.hooks.rotate("river"),
    key = e.hooks.rotate("river"),
    body = {
      harness: "Claude Code",
      event: "PreToolUse",
      tool: "Read",
      session: context.session,
      text: "sample",
      reportedTokens: 123,
      routed: true,
    };
  await expect(
    e.hooks.receive("morgan", org.region, { PATCH_ORG_KEY: old }, body),
  ).rejects.toThrow();
  e.virtual.governance.rules.save({
    scope: "agent_monitor",
    id: "ask",
    action: "ask_user",
    phase: "preTool",
  });
  expect(
    (
      await e.hooks.receive(
        "morgan",
        org.region,
        { MINTMCP_ORG_KEY: key },
        body,
      )
    ).action,
  ).toBe("block");
  expect(
    (
      await e.hooks.receive(
        "morgan",
        org.region,
        { PATCH_ORG_KEY: key },
        { ...body, interactive: true },
      )
    ).action,
  ).toBe("ask_user");
  expect(e.explorer.aggregate("river", "usage", "actor")[0]).toMatchObject({
    reportedTokens: 246,
    microcents: 0,
  });
  expect(e.explorer.aggregate("river", "spend", "actor")[0].microcents).toBe(
    llm.usage("desk"),
  );
  expect(e.explorer.trace("morgan", context.session)).toHaveLength(3);
  expect(e.audit.hourly("river")).toHaveLength(2);
  expect(e.explorer.query("morgan").every((r) => !r.payload)).toBe(true);
  for (const h of harnesses)
    expect(
      JSON.stringify(rollout(h, "EU", "desk", "Windows", "Intune")),
    ).not.toContain(key);
});
it("upgrades legacy YAML once, rejects raw secrets and serializes per-branch runs", async () => {
  const { e } = setup(),
    v = e.virtual,
    c = e.coworkers;
  v.create("legacy", "Linked", "Demo", "river");
  const yaml =
    "slug: review-bot\nrepo: example/review\ntriggers: [manual, schedule]\nsecrets:\n  DEMO: ";
  expect(() => c.importLegacy("river", yaml + "raw", "legacy")).toThrow();
  const slug = c.importLegacy("river", yaml + "'{{secrets.DEMO}}'", "legacy");
  const bridge = c.upgrade("river", slug, false);
  expect(bridge).toContain("workflow_dispatch");
  expect(c.upgrade("river", slug, true)).toBe(bridge);
  expect(c.list()[0]).toMatchObject({ legacy: false, manualBridge: true });
  await c.secret("river", slug, "DEMO");
  for (let i = 0; i < 2; i++)
    c.enqueue("river", slug, "manual", "main", "sample", "text-small");
  const results = await Promise.all([
    c.process("river", slug, "main"),
    c.process("river", slug, "main"),
  ]);
  expect(results).toContain("Branch busy.");
  expect(c.runs().map((r) => r.status)).toEqual(["succeeded", "queued"]);
  c.cancel("river", c.runs()[1].id);
  c.schedule("river", slug, "* * * * *", 0);
  c.tick();
  c.tick();
  expect(c.runs()).toHaveLength(3);
  expect(c.list()[0].files.get("main:agent/activity-log.csv")).toContain(
    "succeeded",
  );
});
