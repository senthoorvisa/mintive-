import { it, expect } from "vitest";
import { createSession } from "@/lib/repositories/enterprise-session";
import { permissions } from "@/lib/demo-data/organizations";
const actor = "river",
  slug = "writer",
  read = "source-1__read",
  write = "source-1__write";
function setup() {
  const session = createSession(),
    org = session.tenants[0],
    env = session.environments[0],
    { coworkers: c, virtual: v, gateway } = env;
  const id = gateway.install({
    name: "Docs",
    mode: "Shared API key",
    url: "https://docs.example.test",
  });
  v.publish(
    id,
    {
      instructions: "",
      tools: ["read", "write"].map((name) => ({
        name,
        description: name,
        inputSchema: {},
      })),
    },
    actor,
  );
  c.create(actor, {
    slug,
    repo: "demo/docs",
    triggers: {
      events: ["manual", "schedule", "pr_review_comment", "slack"],
      slack_allowed_bot_ids: ["approved"],
    },
    connectors: [id],
    allowed_tools: [read],
    modes: ["mentioned_threads"],
    timeout: 60,
  });
  const w = c.list()[0];
  return { env, org, c, v, w, id };
}
it("enforces gateway discovery, direct calls, delegated scope and post-run cleanup", async () => {
  const { env, org, c, v, w } = setup();
  const handle = await v.governance.agents.issueBearer(w.identity, 60);
  expect(
    (await v.listForCaller(w.bundle, actor, "Codex", handle)).map(
      (t) => t.name,
    ),
  ).toEqual([read]);
  expect(v.list(w.bundle, actor, "Codex").map((t) => t.name)).toEqual([read]);
  await expect(v.call(w.bundle, actor, write, {}, "", handle)).rejects.toThrow(
    "unavailable",
  );
  c.syncMemory(actor, slug, "main", { ".claude/agents/editor.md": "Editor" });
  org.features.zdr_enabled = true;
  env.audit.setLogging(false);
  const id = c.enqueue(
    actor,
    slug,
    "manual",
    "main",
    "unredacted demo",
    "text-small",
  );
  let late = () => {};
  expect(
    await c.process(actor, slug, "main", async (b) => {
      late = () => b.write("agent/late", "no");
      expect(b.expires).toBeGreaterThan(env.now() + 119000);
      expect(() => b.delegate("editor", [])(read)).toThrow();
      await expect(b.delegate("editor", [write])(write)).rejects.toThrow();
      expect(await b.delegate("editor", [read])(read)).toHaveProperty("result");
      expect(() => b.write("agent/../escape", "x")).toThrow();
      b.write("agent/task.md", "ok");
    }),
  ).toBe("succeeded");
  expect(late).toThrow();
  expect(c.active(id)).toBe(false);
  const files = c.list()[0].files;
  expect(files.get("main:agent/task.md")).toBe("ok");
  expect(files.get("main:agent/transcripts/" + id + ".json")).toContain(
    "unredacted demo",
  );
  const pull = c.enqueue(actor, slug, "manual", "main", "edit", "text-small");
  await c.process(actor, slug, "main", async (b) => {
    b.write("agent/task.md", "new");
    b.write("agent-other/task.md", "out");
  });
  expect(c.pulls()[0].id).toBe(pull);
  expect(c.list()[0].files.get("main:agent/task.md")).toBe("ok");
  c.review(actor, pull, "rewrite");
  expect(c.runs().at(-1)?.prompt).toBe("rewrite");
});
it("restricts ephemeral placeholders, self edits, schedules and legacy agents", async () => {
  const { c, w } = setup();
  c.create(actor, { slug: "legacy", repo: "demo/repo" }, w.bundle);
  expect(() => c.get_agent_config(actor, "legacy")).toThrow();
  const other = c.create(actor, {
    slug: "broker",
    repo: "demo/repo",
    triggers: ["manual", "schedule"],
    secrets: { MY_KEY: "{{secrets.MY_KEY}}" },
  });
  await c.secret(actor, other, "MY_KEY");
  c.enqueue(actor, other, "manual", "main", "test", "text-small");
  let handle = "";
  expect(
    await c.process(actor, other, "main", async (b) => {
      handle = b.placeholders.MY_KEY;
      await expect(
        b.request("https://github.com.evil.test", handle),
      ).rejects.toThrow();
      await expect(b.request("https://github.com", "fake")).rejects.toThrow();
      expect(await b.request("https://github.com", handle)).toMatchObject({
        substituted: true,
      });
      const { version } = b.get_agent_config();
      expect(() => b.update_agent_config(version, { slug: "new" })).toThrow();
      expect(() =>
        b.update_agent_config(version, { agent_dir: "new" }),
      ).toThrow();
      expect(() =>
        b.update_agent_config(version, { allowed_tools: [read] }),
      ).toThrow();
      b.update_agent_config(version, { model: "text-large" });
      expect(() => b.update_agent_config(version, {})).toThrow("409");
      b.update_agent_schedule([{ cron: "* * * * *", at: 0 }]);
      expect(() =>
        b.update_agent_schedule(Array(11).fill({ cron: "* * * * *", at: 0 })),
      ).toThrow();
    }),
  ).toBe("succeeded");
  expect(c.schedules()).toHaveLength(1);
  expect(JSON.stringify([...c.list()[2].files])).not.toContain(handle);
});
it("authenticates Slack apps, threads, cooldown, context intersection, bot filtering, FIFO and stop", async () => {
  const { env, c } = setup(),
    s = env.slack;
  s.connect(actor, "demo");
  s.map(actor, "U", actor, [read, write]);
  s.channel(actor, "C", [read]);
  const app = await s.provision(actor, slug, {
    path: "manual",
    name: "Writer",
    avatar: "W",
  });
  for (const path of ["takeover", "managed"]) {
    c.create(actor, { slug: path, repo: "demo/docs" });
    await s.provision(actor, path, {
      path,
      name: path,
      avatar: "x",
      existing: path === "takeover" ? "B" : undefined,
    });
  }
  expect(new Set(s.apps().map((a) => a.bot)).size).toBe(3);
  await expect(
    s.provision(actor, "takeover", {
      path: "managed",
      name: "New",
      avatar: "N",
    }),
  ).rejects.toThrow();
  const packet = (
    kind: "mention" | "dm" | "reply" | "stop",
    text = "demo",
    bot = "",
    run = "",
  ) =>
    s.fixture(slug, {
      id: crypto.randomUUID(),
      channel: "C",
      thread: "T",
      user: "U",
      kind,
      text,
      bot,
      run,
      files: ["demo.md"],
      reaction: "wave",
    });
  const first = await packet("mention", "first");
  await expect(
    s.receive(slug, { ...first, body: first.body + " " }),
  ).rejects.toThrow();
  await expect(s.receive("managed", first)).rejects.toThrow();
  for (const bot of [app.bot, "unknown"])
    expect(
      (await s.receive(slug, await packet("mention", "demo", bot))).run,
    ).toBe("");
  const a = await s.receive(slug, first);
  expect(a.status).toBe("working…");
  expect((await s.receive(slug, first)).run).toBe("");
  expect((await s.receive(slug, await packet("reply", "unrelated"))).run).toBe(
    "",
  );
  const b = await s.receive(slug, await packet("reply"));
  expect(c.runs().at(-1)?.prompt).toContain("first");
  expect((await s.receive(slug, await packet("reply"))).run).toBe("");
  expect(
    (await s.receive(slug, await packet("mention", "demo", "approved"))).run,
  ).toBeTruthy();
  expect((await s.receive(slug, await packet("dm"))).run).toBeTruthy();
  await expect(s.progress(actor, b.run)).rejects.toThrow("earlier");
  expect(s.tools(slug, "C", "U")).toEqual([read]);
  s.channel(actor, "C", [write]);
  expect(
    await s.progress(actor, a.run, async (box) => {
      await box.call(read);
    }),
  ).toBe("failed");
  const started = Promise.withResolvers<void>();
  const running = s.progress(actor, b.run, async () => {
    started.resolve();
    await new Promise(() => {});
  });
  await started.promise;
  expect(c.active(b.run)).toBe(true);
  await s.receive(slug, await packet("stop", "", "", b.run));
  expect(await running).toBe("cancelled");
  expect(c.active(b.run)).toBe(false);
});
it("scopes and rotates keys, reconciles safely, excludes the kill switch and counts usage", async () => {
  const { env, org } = setup(),
    a = env.admin;
  expect(() => a.issue("morgan", ["org:agents:manage"])).toThrow();
  const k = a.issue(actor, [...permissions]),
    path = "/v1/admin/",
    request = (method: string, p: string, data?: unknown) =>
      a.request(k.value, method, path + p, data);
  expect(k.value.startsWith("patch_adm_")).toBe(true);
  expect(JSON.stringify(request("GET", "keys"))).not.toContain(k.value);
  expect(() => request("POST", "gateway_kill_switch_active", true)).toThrow();
  const doc =
    "resources:\n  - kind: connectors\n    id: example\n    spec: {name: Example, secretRef: provider://cloud/key}";
  expect(request("POST", "gitops/plan", doc)).toHaveLength(1);
  expect(request("GET", "connectors")).toEqual([]);
  expect(request("POST", "gitops/apply", doc)).toHaveLength(1);
  expect(request("POST", "gitops/apply", doc)).toEqual([]);
  expect(() =>
    request(
      "POST",
      "gitops/apply",
      doc.replace("provider://cloud/key", "plaintext"),
    ),
  ).toThrow();
  expect(request("POST", "gitops/apply", { resources: [] })).toEqual([]);
  expect(
    request("POST", "gitops/apply", { resources: [], prune: true }),
  ).toHaveLength(1);
  await env.audit.ingest("llm.inference", actor, { cost: 12 });
  await env.audit.ingest("agent_monitor.hook", actor);
  await env.audit.ingest("MCP tool call", actor);
  expect(request("GET", "usage")).toEqual({
    mcpCalls: 1,
    llmMicrocents: 12,
    monitorEvents: 1,
  });
  const rotated = request("POST", "keys/" + k.id + "/rotate") as typeof k;
  expect(() => request("GET", "keys")).toThrow();
  a.request(rotated.value, "DELETE", path + "keys/" + k.id);
  expect(() => a.request(rotated.value, "GET", path + "keys")).toThrow();
  expect(org.features.gateway_kill_switch_active).toBe(false);
});
it("keeps Admin MCP independent of the kill switch and binds confirmations to human, diff, and expiry", async () => {
  const { env, org, v, id, w } = setup(),
    m = env.adminMcp;
  await expect(m.login("morgan")).rejects.toThrow();
  const caller = await m.login(actor),
    agent = {
      bundle: w.bundle,
      workload: await v.governance.agents.issueBearer(w.identity, 600),
    };
  await expect(m.list(agent)).rejects.toThrow();
  m.grant(actor, w.identity, actor);
  v.kill(actor, true);
  expect(await m.list(agent)).toHaveLength(20);
  expect(
    await m.call(agent, "start_onboarding", { vmcpId: w.bundle }),
  ).toMatchObject({ connectors: [{ id }] });
  const args = { connector: id, direction: "Request", mode: "monitoring" };
  const preview = async () =>
    (await m.call(caller, "set_mint_guard_override", {
      ...args,
      preview: true,
    })) as { confirmation_token: string };
  const { confirmation_token } = await preview(),
    apply = { ...args, preview: false, confirmation_token };
  org.members[1].role = "Admin";
  await expect(
    m.call(await m.login("morgan"), "set_mint_guard_override", apply),
  ).rejects.toThrow();
  await expect(
    m.call(agent, "set_mint_guard_override", apply),
  ).rejects.toThrow();
  await expect(
    m.call(caller, "set_mint_guard_override", { ...apply, mode: "off" }),
  ).rejects.toThrow();
  await m.call(caller, "set_mint_guard_override", apply);
  expect(env.audit.read(actor).at(-1)?.actor).toBe(actor);
  await expect(
    m.call(caller, "set_mint_guard_override", apply),
  ).rejects.toThrow();
  const expired = await preview();
  env.advance();
  await expect(
    m.call(caller, "set_mint_guard_override", {
      ...apply,
      confirmation_token: expired.confirmation_token,
    }),
  ).rejects.toThrow();
});
it("requires explicit hosted routing, uses single-use submission and exercises tool and rule management", async () => {
  const { env, v, w } = setup(),
    m = env.adminMcp,
    user = await m.login(actor);
  const n = env.gateway.createNetwork("local", ["hosted.example.test"]);
  env.gateway.heartbeat(n, 1);
  expect(await m.call(user, "list_ready_private_networks")).toHaveLength(1);
  const args = { name: "Docs", artifact: "docs", environment: ["API_KEY"] };
  await expect(m.call(user, "deploy_hosted_connector", args)).rejects.toThrow();
  await expect(
    m.call(user, "deploy_hosted_connector", {
      ...args,
      network: n,
      secret: "no",
    }),
  ).rejects.toThrow();
  const id = (await m.call(user, "deploy_hosted_connector", {
    ...args,
    network: n,
  })) as string;
  expect(
    await m.call(user, "get_hosted_connector_status", { id }),
  ).toMatchObject({ live: 1 });
  await m.call(user, "restart_hosted_connector", { id });
  const link = (await m.call(user, "get_secret_submission_link", {
    id,
    name: "API_KEY",
  })) as string;
  v.hosted.submit(link, actor);
  expect(() => v.hosted.submit(link, actor)).toThrow();
  await m.call(user, "update_vmcp_metadata", {
    vmcpId: w.bundle,
    display: "Docs",
    description: "changed",
  });
  await m.call(user, "set_tool_enabled", {
    vmcpId: w.bundle,
    tool: read,
    enabled: false,
  });
  expect(
    await m.call(user, "list_vmcp_tools", { vmcpId: w.bundle }),
  ).toContainEqual(expect.objectContaining({ name: read, enabled: false }));
  await m.call(user, "create_rule", {
    id: "block",
    scope: "org",
    phase: "Pre",
    action: "block",
  });
  expect(
    await m.call(user, "test_rule", {
      bundle: w.bundle,
      connector: id,
      tool: read,
      value: "demo",
      phase: "Pre",
    }),
  ).toMatchObject({ effects: ["block"] });
});
it("binds Teams approvals to tenant, verified identity, RBAC and one atomic decision", async () => {
  const { env, v, w, id } = setup(),
    t = env.teams;
  t.configure(actor, {
    tenant: crypto.randomUUID(),
    channel: "C",
    team: "T",
    directConnect: true,
  });
  v.governance.guard.setMode(actor, "monitoring");
  await v.governance.guard.screen(id, read, "Request", "injection", actor);
  await v.approvals.request(w.bundle, id, read, {}, "morgan");
  expect(t.feed().alerts.map((a) => a.type)).toEqual([
    "Manifest drift",
    "High severity",
  ]);
  const card = t.feed().approvals[0],
    user = { oid: crypto.randomUUID(), upn: "river@example.test" },
    token = await t.fixture(user);
  await expect(t.click(token, card.actions[0].data)).rejects.toThrow();
  t.verifyMember(actor, actor, user);
  await expect(t.click(token + "bad", card.actions[0].data)).rejects.toThrow();
  const other = { oid: crypto.randomUUID(), upn: "morgan@example.test" };
  t.verifyMember(actor, "morgan", other);
  await expect(
    t.click(await t.fixture(other), card.actions[0].data),
  ).rejects.toThrow();
  const decisions = await Promise.allSettled(
    card.actions.map((a) => t.click(token, a.data)),
  );
  expect(decisions.filter((d) => d.status === "fulfilled")).toHaveLength(1);
  expect(t.feed().approvals).toEqual([]);
});

it("exercises the catalog and middleware lifecycle with typed MCP discovery", async () => {
  const { env, w, id } = setup(),
    m = env.adminMcp,
    caller = await m.login(actor);
  for (const tool of await m.list(caller))
    expect(m.schema(tool as Parameters<typeof m.call>[1])).toMatchObject({
      type: "object",
    });
  expect(await m.call(caller, "search_catalog", { query: "sales" })).toContain(
    "Salesforce",
  );
  expect(
    await m.call(caller, "inspect_connector_requirements", {
      name: "Salesforce",
    }),
  ).toHaveProperty("mode");
  const catalog = await m.call(caller, "install_catalog_connector", {
    name: "Salesforce",
  });
  const remote = await m.call(caller, "add_remote_mcp_server", {
    name: "Issues",
    url: "https://issues.example.test/mcp",
  });
  for (const cid of [remote, catalog])
    expect(
      env.gateway.snapshot().connectors.find((c) => c.id === cid)?.attached,
    ).toBe(false);
  expect(await m.call(caller, "list_mint_guard_findings")).toEqual([]);
  const config = {
    id: "check",
    template: "Client IP allowlist",
    scope: "vmcp",
    target: w.bundle,
    phase: "Pre",
    failure_mode: "fail_closed",
  };
  expect(await m.call(caller, "create_gateway_middleware", config)).toBe(1);
  expect(
    await m.call(caller, "create_gateway_middleware", {
      ...config,
      ips: ["192.0.2.1"],
    }),
  ).toBe(2);
  await m.call(caller, "rollback_gateway_middleware", {
    id: "check",
    version: 1,
  });
  expect(env.virtual.governance.middleware.list()[0].pin).toBe(1);
  expect(
    await m.call(caller, "test_gateway_middleware", {
      id: "check",
      connector: id,
      bundle: w.bundle,
      tool: read,
      value: "sample",
    }),
  ).toMatchObject({ action: "block" });
});
it("supports scoped CRUD across the declarative resource kinds", () => {
  const { env } = setup(),
    api = env.admin,
    key = api.issue(actor, [...permissions]),
    limited = api.issue(actor, ["org:vmcp:manage"]);
  const specs = {
    connectors: { name: "Docs" },
    vmcps: { name: "Docs" },
    "tool-overrides": { vmcp: "demo", tool: "read", enabled: true },
    "tool-approvals": { vmcp: "demo", tool: "read", required: true },
    "access-lists": { vmcp: "demo", members: ["river"], level: "can_edit" },
    "agent-identities": { name: "Demo", vmcp: "demo", enabled: true },
    "skill-attachments": { agent: "bot", skill: "read", version: "latest" },
    rules: { tool: "read", action: "block", enabled: true },
    middleware: { vmcp: "demo", template: "Sample", enabled: true },
    "mint-guard-overrides": {
      connector: "demo",
      direction: "Request",
      mode: "monitoring",
    },
    "mint-guard-triage": { finding: "demo", status: "benign" },
    "llm-policies": { name: "Sample", models: ["text-small"] },
    budgets: { policy: "demo", microcents: 300 },
    coworkers: { name: "Writer", repo: "demo/docs" },
    "siem-destinations": { name: "Logs", enabled: false },
  };
  for (const [kind, spec] of Object.entries(specs)) {
    const path = "/v1/admin/" + kind,
      item = path + "/one";
    const result = api.request(key.value, "POST", path, { id: "one", spec });
    expect(api.request(key.value, "GET", item)).toEqual(result);
    expect(api.request(key.value, "PUT", item, spec)).toEqual(result);
    expect(api.request(key.value, "PATCH", item, {})).toEqual(result);
    expect(api.request(key.value, "DELETE", item)).toBe(true);
  }
  expect(() =>
    api.request(limited.value, "POST", "/v1/admin/keys", {
      permissions: ["org:settings:manage"],
    }),
  ).toThrow();
  expect(() =>
    api.request(limited.value, "GET", "/v1/admin/connectors"),
  ).toThrow();
});
