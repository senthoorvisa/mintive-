import { describe, expect, it } from "vitest";
import { createSession } from "@/lib/repositories/enterprise-session";
import { createPrincipals } from "@/lib/repositories/agent-principals";
import { createLimits } from "@/lib/repositories/gateway-limits";
import { parseBundle, skillFixture } from "@/lib/repositories/skill-library";
import { canonicalIp, templates } from "@/lib/repositories/middleware-demo";
import { demoProtocol } from "@/lib/repositories/mcp-protocol";
const env = () => createSession().environments[0];
describe("workload fixtures", () => {
  it("binds grants to a tenant-local dedicated gateway and keeps its audit actor under an interactive lock", async () => {
    const e = env(),
      v = e.virtual,
      w = v.createAgent("river", "CI"),
      a = v.governance.agents;
    const id = e.gateway.install({
      name: "Notes",
      url: "https://notes.example.test",
      mode: "Shared API key",
    });
    v.attach(w.slug, id, "notes", "river");
    v.publish(
      id,
      {
        instructions: "",
        tools: [{ name: "read", description: "", inputSchema: {} }],
      },
      "river",
    );
    v.setLock(w.slug, v.oauth(w.slug).register("demo://client/one"), "river");
    const token = await a.issueBearer(w.id);
    const r = await v.call(w.slug, "", "notes__read", {}, "", token);
    expect(r.result?.tokenLifetime).toBe(120);
    expect(e.audit.read("river").at(-1)?.actor).toBe(w.id);
    await expect(a.resolve(token, "another")).rejects.toThrow();
    await expect(
      env().virtual.governance.agents.resolve(token, w.slug),
    ).rejects.toThrow();
    const client = await a.issueClient(w.id);
    const reply = await demoProtocol(v, {
      slug: w.slug,
      method: "POST",
      path: "/oauth/token",
      actor: "",
      body: {
        grant_type: "client_credentials",
        client_id: w.id,
        client_secret: client,
      },
    });
    expect(reply).toHaveProperty("expires_in", 1800);
    a.setActive(w.id, false);
    await expect(
      v.call(w.slug, "", "notes__read", {}, "", token),
    ).rejects.toThrow();
  });
  it("checks signed federation claims, key rotation and expiry", async () => {
    let time = 0;
    const a = createPrincipals(() => time);
    a.add("agent:x", "x", "x");
    const t = await a.issueBearer("agent:x", 1);
    time = 1000;
    await expect(a.resolve(t, "x")).rejects.toThrow();
    const trust = {
      issuer: "Kubernetes" as const,
      audience: "demo",
      claims: { namespace: "local" },
    };
    a.trust("agent:x", trust);
    await expect(
      a.federate("agent:x", await a.assertion({ ...trust, audience: "other" })),
    ).rejects.toThrow();
    const assertion = await a.assertion(trust);
    await expect(a.federate("agent:x", assertion.slice(1))).rejects.toThrow();
    const grant = await a.federate("agent:x", assertion);
    expect((await a.resolve(grant, "x")).id).toBe("agent:x");
    a.revoke("agent:x");
    await expect(a.resolve(grant, "x")).rejects.toThrow();
    time += 121000;
    await expect(a.federate("agent:x", assertion)).rejects.toThrow();
  });
});
describe("skill resources", () => {
  it("validates frontmatter, paths, size and count, and flags inert scripts", () => {
    const files = skillFixture("a-skill");
    expect(
      parseBundle(
        [...files, { path: "scripts/task.js", text: "sample text" }],
        "a-skill",
      ).has_scripts,
    ).toBe(true);
    for (const path of [
      "scripts/../outside",
      "references/.git/config",
      "archive.zip",
      "/scripts/a",
      "scripts//a",
    ])
      expect(() => parseBundle([...files, { path, text: "" }])).toThrow();
    for (const bad of ["A", "a--b", "-a", "a_2"])
      expect(() => parseBundle(skillFixture(bad))).toThrow();
    expect(() => parseBundle(files, "different")).toThrow();
    expect(() =>
      parseBundle([
        ...files,
        { path: "scripts/link", text: "", symlink: true },
      ]),
    ).toThrow();
    expect(() => parseBundle(Array(101).fill(files[0]))).toThrow();
    expect(() =>
      parseBundle([
        ...files,
        { path: "references/big", text: "x".repeat(5 * 1024 * 1024) },
      ]),
    ).toThrow();
  });
  it("supports signed sync, immutable versions, pins, distribution controls and scoped MCP reads", async () => {
    const e = env(),
      v = e.virtual,
      s = v.governance.skills;
    v.create("desk", "Desk", "", "river");
    expect(() => s.create("morgan", skillFixture("draft"))).toThrow();
    s.importFixture("river", "meeting-brief");
    s.attach("river", "meeting-brief", "vmcp:desk", 1);
    const event = await s.syncFixture("river", "meeting-brief");
    await expect(
      s.acceptSync("river", event.body + " ", event.signature),
    ).rejects.toThrow();
    await s.acceptSync("river", event.body, event.signature);
    await expect(
      s.acceptSync("river", event.body, event.signature),
    ).rejects.toThrow();
    expect(() =>
      s.edit("river", "meeting-brief", skillFixture("meeting-brief")),
    ).toThrow();
    const req = {
      slug: "desk",
      method: "POST" as const,
      path: "/mcp",
      actor: "river",
      body: {
        method: "resources/read",
        params: { uri: "skill://meeting-brief/SKILL.md" },
      },
    };
    expect(JSON.stringify(await demoProtocol(v, req))).toContain("Revision 1");
    s.attach("river", "meeting-brief", "vmcp:desk", "latest");
    expect(JSON.stringify(await demoProtocol(v, req))).toContain("Revision 2");
    s.rollback("river", "meeting-brief", 1);
    expect(JSON.stringify(await demoProtocol(v, req))).toContain("Revision 1");
    s.setEnabled("river", false);
    await expect(demoProtocol(v, req)).rejects.toThrow();
  });
});
describe("directional screening", () => {
  it("preserves request findings, restricts result ignores, applies directional override and fails open", async () => {
    const e = env(),
      g = e.virtual.governance.guard;
    g.setMode("river", "enforcing");
    await g.ignore("river", "c", "t", "EMAIL_ADDRESS", true);
    expect(await g.screen("c", "t", "Response", "email", "river")).toBe(
      "ignored",
    );
    expect(g.view().records).toHaveLength(0);
    expect(await g.screen("c", "t", "Request", "email", "river")).toBe(
      "informational",
    );
    for (const k of ["ssn", "card", "secret", "harmful"] as const)
      expect(await g.screen("c", "t", "Response", k, "river")).toBe(
        "informational",
      );
    for (const type of ["SSN", "PAYMENT_CARD", "API_KEY", "INSTRUCTION"])
      await expect(g.ignore("river", "c", "t", type, true)).rejects.toThrow();
    await expect(
      g.ignore("morgan", "c", "t", "PHONE_NUMBER", true),
    ).rejects.toThrow();
    expect(await g.screen("c", "t", "Request", "injection", "river")).toBe(
      "block",
    );
    expect(
      await g.screen("c", "t", "Request", "injection", "river", "dismissed"),
    ).toBe("informational");
    expect(
      await g.screen("c", "t", "Request", "injection", "river", "timeout"),
    ).toBe("fail_open");
    g.override("river", "c", "Response", "monitoring");
    expect(await g.screen("c", "t", "Response", "injection", "river")).toBe(
      "would_block",
    );
    g.override("river", "c", "Request", "off");
    expect(await g.screen("c", "t", "Request", "injection", "river")).toBe(
      "off",
    );
    const ids = g.view().groups[0].map((f) => f.id);
    await expect(
      g.triage("river", ids, "benign", "x".repeat(1001)),
    ).rejects.toThrow();
    await g.triage("river", ids, "benign", "sample");
    expect(g.view().groups).toHaveLength(0);
    for (let i = 1; i < 50; i++)
      await g.ignore("river", "c", "tool" + i, "PHONE_NUMBER", true);
    await expect(
      g.ignore("river", "c", "other", "EMAIL_ADDRESS", true),
    ).rejects.toThrow();
    expect(g.view(e.now() + 1000).records).toHaveLength(0);
  });
});
describe("stacked gateway limits", () => {
  it("keeps enforcement independent, refills shared buckets and fails with exact messages", () => {
    let time = 0;
    const l = createLimits(() => time),
      r = {
        id: "policy",
        target: "desk",
        limit: 1,
        period: "minute",
        applies_to: "everyone_combined",
        tools: ["a", "b"],
        mode: "monitor_only",
        on_unavailable: "block",
      };
    l.set(r);
    l.take("desk", "one", "c", "a");
    expect(l.take("desk", "two", "c", "b")).toContain("policy");
    l.set({ ...r, mode: "enforce" });
    l.take("desk", "two", "c", "a");
    expect(() => l.take("desk", "one", "c", "b")).toThrow(
      "Tool call rate limit reached. Try again in 60 seconds.",
    );
    time += 60000;
    l.take("desk", "one", "c", "b");
    l.available(false);
    expect(() => l.take("desk", "one", "c", "b")).toThrow(
      "Tool call blocked because the rate limit service is unavailable. Please retry later.",
    );
    l.set({ ...r, mode: "enforce", on_unavailable: "allow" });
    l.take("desk", "one", "c", "a");
    expect(() => l.set({ ...r, limit: 0 })).toThrow();
    expect(() => l.set({ ...r, limit: 1000000001 })).toThrow();
  });
});
describe("rule and middleware lab", () => {
  const ctx = {
    bundle: "desk",
    actor: "river",
    connector: "notes",
    tool: "read",
    clientIp: "::ffff:192.0.2.1",
  };
  it("matches hook scope, regex and structured arguments, and gates ask_user", async () => {
    const g = env().virtual.governance;
    expect(() =>
      g.rules.save({
        id: "q",
        scope: "vmcp",
        phase: "Pre",
        action: "ask_user",
      }),
    ).toThrow();
    g.rules.save({
      id: "q",
      scope: "agent_monitor",
      target: "river",
      phase: "preTool",
      action: "ask_user",
      regex: "re(v|w)iew",
      field: "kind",
      equals: "review",
    });
    expect(
      (await g.policy(ctx, "preTool", { kind: "review" })).effects,
    ).toContain("ask_user");
    expect(
      (
        await g.policy({ ...ctx, actor: "other" }, "preTool", {
          kind: "review",
        })
      ).effects,
    ).toEqual([]);
  });
  it("executes all six isolated templates with exact fixture egress, pinned revisions and failure modes", async () => {
    const m = env().virtual.governance.middleware;
    expect(canonicalIp(ctx.clientIp)).toBe("192.0.2.1");
    expect(canonicalIp("2001:0db8:0:0:0:0:0:1")).toBe("2001:db8::1");
    const base = {
      id: "m",
      scope: "vmcp",
      target: "desk",
      phase: "Pre",
      ips: ["192.0.2.1"],
      allowed_domains: [
        "bedrock.example.test",
        "armor.example.test",
        "moderation.example.test",
        "teleskope.example.test",
      ],
      failure_mode: "fail_closed",
    };
    for (const [i, template] of templates.entries()) {
      m.save({ ...base, template });
      expect((await m.dryrun("m", ctx, {}, "flagged")).action).toBe(
        i === 0 ? "allow" : i === 2 ? "mask" : "block",
      );
    }
    m.pin("m", 1);
    expect((await m.dryrun("m", ctx, {})).action).toBe("allow");
    m.save({
      ...base,
      template: templates[1],
      allowed_domains: [],
      failure_mode: "fail_open",
    });
    expect((await m.dryrun("m", ctx, {})).action).toBe("fail_open");
    m.enable("m", false);
    expect((await m.apply(ctx, "Pre", {}, "flagged", [])).effects).toEqual([]);
    await m.secret("m");
    expect(m.list()[0].hasSecret).toBe(true);
    m.save({
      ...base,
      template: templates[0],
      timeout: 15,
      source: "while(true){}",
    });
    expect((await m.dryrun("m", ctx, {})).action).toBe("block");
  });
});
