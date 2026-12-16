import { expect, it } from "vitest";
import { createSession } from "@/lib/repositories/enterprise-session";
import { challenge } from "@/lib/repositories/bundle-oauth";
import { demoProtocol } from "@/lib/repositories/mcp-protocol";
import { verifyAuditRecordOffline } from "@/lib/security/signed-record";
function setup() {
  const session = createSession(),
    env = session.environments[0],
    org = session.tenants[0],
    v = env.virtual;
  const id = env.gateway.install({
    name: "Notes",
    url: "https://notes.example.test",
    mode: "Shared API key",
  });
  v.create("desk", "Research", "Notes for the team", "river");
  v.attach("desk", id, "notes", "river");
  const spec = {
    instructions: "Use sample notes",
    tools: [
      {
        name: "read",
        description: "Read a note",
        inputSchema: { type: "object" },
      },
    ],
  };
  v.publish(id, spec, "river");
  const config = {
    display: "Desk",
    description: "Description",
    instructions: "Sample context",
    entire: true,
    approval: true,
    ttl: 30,
    separate: true,
  };
  v.configure("desk", "river", config);
  return { session, env, org, v, id, spec, config };
}
it("keeps serving a healthy revision, validates HTTP rules and isolates expiring one-time links", async () => {
  const { v, env } = setup(),
    h = v.hosted,
    s = {
      source: "Private npm",
      artifact: "@demo/research",
      transport: "stdio",
      personalEnv: ["TOKEN"],
    };
  for (const wrong of [
    { transport: "http" },
    { replicas: 0 },
    { transport: "http", personalEnv: [], port: 8001 },
    { transport: "http", personalEnv: [], path: "/" },
    { network: "another-org" },
  ])
    expect(() => h.stage("demo", { ...s, ...wrong })).toThrow();
  h.stage("demo", s);
  await h.check("demo", 1, true);
  const link = h.submission("demo", "TOKEN", "morgan");
  expect(() => h.submit(link, "river")).toThrow();
  h.submit(link, "morgan");
  expect(() => h.submit(link, "morgan")).toThrow();
  expect(h.readiness("demo", "morgan").missing).toEqual([]);
  expect(h.readiness("demo", "river").missing).toEqual(["TOKEN"]);
  const expired = h.submission("demo", "TOKEN", "morgan");
  env.advance();
  env.advance();
  expect(() => h.submit(expired, "morgan")).toThrow();
  h.stage("demo", { ...s, artifact: "v2" });
  await h.check("demo", 2, false);
  expect(h.inspect("demo").live).toBe(1);
  await h.check("demo", 2, true);
  h.rollback("demo", 1);
  expect(h.inspect("demo").live).toBe(1);
  expect(h.inspect("demo").revisions[0].spec.artifact).toBe(s.artifact);
});
it("checks PKCE, redirect binding, lock, refresh rotation, access revocation and replay", async () => {
  const { v, org } = setup(),
    o = v.oauth("desk"),
    redirect = "demo://client/test",
    a = o.register(redirect),
    b = o.register(redirect),
    verifier = "a".repeat(64),
    hash = await challenge(verifier);
  expect(() => o.authorize(a, redirect, "morgan", hash, "plain")).toThrow();
  const code = o.authorize(a, redirect, "morgan", hash, "S256");
  await expect(o.exchange(code, a, redirect, "b".repeat(64))).rejects.toThrow();
  v.setLock("desk", a, "river");
  expect(() => o.register(redirect)).toThrow();
  expect(() => o.authorize(b, redirect, "river", hash, "S256")).toThrow();
  const grant = await o.exchange(code, a, redirect, verifier);
  await expect(o.exchange(code, a, redirect, verifier)).rejects.toThrow();
  const next = o.rotate(grant.refresh, a);
  expect(() => o.rotate(grant.refresh, a)).toThrow();
  expect(o.principal(next.access)).toBe("morgan");
  org.members[1].status = "suspended";
  expect(() => o.principal(next.access)).toThrow();
});
it("holds new tools, retains character diffs and denies disabled calls through every client", async () => {
  const { v, org, id, spec } = setup();
  org.features.require_manual_tool_approval = true;
  v.publish(
    id,
    {
      instructions: "Use sample notes!",
      tools: [
        { ...spec.tools[0], description: "Read a note." },
        { ...spec.tools[0], name: "new" },
      ],
    },
    "river",
  );
  const changes = v.manifest.alerts().at(-1)!.changes;
  expect(changes.find((c) => c.field === "read.description")?.added).toBe(".");
  expect(changes.find((c) => c.field === "instructions")?.added).toBe("!");
  expect(v.list("desk", "morgan", "Claude Code").map((t) => t.name)).toEqual([
    "notes__read",
  ]);
  await expect(v.call("desk", "river", "notes__new", {})).rejects.toThrow(
    /unavailable/,
  );
  v.curate("desk", "notes__new", true, "river", "connector");
  v.curate("desk", "notes__new", false, "river", "bundle");
  await expect(v.call("desk", "morgan", "notes__new", {})).rejects.toThrow();
  expect(v.manifest.versions(id)).toHaveLength(2);
});
it("binds approval to actor, bundle, tool and canonical arguments, consumes once under contention and signs changes", async () => {
  const { v, env, config } = setup(),
    args = { a: 1, b: "x" };
  for (const ttl of [29, 86401])
    expect(() => v.configure("desk", "river", { ...config, ttl })).toThrow();
  const own = await v.request("desk", "river", "notes__read", {});
  await expect(v.decide(own, "river", true)).rejects.toThrow();
  const id = await v.request("desk", "morgan", "notes__read", args);
  const waiting = v.approvals.wait(id);
  await v.decide(id, "river", true);
  expect(await waiting).toBe("approved");
  await expect(
    v.call("desk", "morgan", "notes__read", { a: 2, b: "x" }, id),
  ).rejects.toThrow();
  const calls = await Promise.allSettled(
    [1, 2].map(() =>
      v.call("desk", "morgan", "notes__read", { b: "x", a: 1 }, id),
    ),
  );
  expect(calls.filter((c) => c.status === "fulfilled")).toHaveLength(1);
  const denied = await v.request("desk", "morgan", "notes__read", args);
  await v.decide(denied, "river", false);
  env.advance();
  await v.approvals.purge();
  const bundle = await env.audit.bundle("river");
  for (const state of [
    "created",
    "approved",
    "consumed",
    "denied",
    "expired",
  ]) {
    const r = bundle.records.find((r) =>
      r.record.event.startsWith("Approval " + state),
    )!;
    expect(await verifyAuditRecordOffline(r, bundle.publicKeyPem)).toBe(true);
  }
});
it("isolates the kill switch and retains browsing, edits, audit and independent tenants", async () => {
  const { v, env, session, config } = setup();
  expect(() => v.kill("morgan", true)).toThrow();
  v.kill("river", true);
  await expect(v.call("desk", "river", "notes__read", {})).rejects.toThrow(
    /paused/,
  );
  expect(v.store("river")).toHaveLength(1);
  v.configure("desk", "river", { ...config, entire: false });
  expect(v.store("morgan")).toEqual([]);
  expect(await env.audit.bundle("river")).toHaveProperty("records");
  const g = session.environments[1].gateway,
    c = g.install({
      name: "Independent",
      mode: "Shared API key",
      url: "https://other.example.test",
    });
  expect((await g.invoke(c, "river")).claims.exp).toBeGreaterThan(0);
});
it("returns credential elicitation, routes a hosted request and previews stream framing", async () => {
  const { v, env, spec, config } = setup();
  v.configure("desk", "river", { ...config, approval: false });
  const c = env.gateway.install({
    kind: "Hosted",
    name: "Hosted",
    mode: "Personal API key",
    url: "https://demo.example.test",
  });
  v.attach("desk", c, "host", "river");
  v.publish(c, spec, "river");
  await expect(v.call("desk", "morgan", "host__read", {})).rejects.toThrow(
    /healthy/,
  );
  v.hosted.stage(c, { source: "Image", artifact: "sample", transport: "http" });
  await v.hosted.check(c, 1, true);
  expect((await v.call("desk", "morgan", "host__read", {})).error?.link).toBe(
    "#connect=" + c,
  );
  env.gateway.connectUser(c, "morgan");
  expect(
    (await v.call("desk", "morgan", "host__read", {})).result,
  ).toMatchObject({ revision: 1, tokenLifetime: 120 });
  const base = {
    slug: "desk",
    actor: "morgan",
    client: "Microsoft 365 Copilot",
  };
  expect(
    await demoProtocol(v, { ...base, method: "GET", path: "/sse" }),
  ).toHaveProperty("frame", expect.stringContaining("/messages"));
  expect(
    await demoProtocol(v, {
      ...base,
      method: "POST",
      path: "/messages",
      accept: "text/event-stream",
      body: { method: "tools/list" },
    }),
  ).toHaveProperty("frame", expect.stringContaining("additionalProperties"));
});
