import { test, expect } from "@playwright/test";
test("bootstraps, syncs all providers and runs signed local chat with JSON and SSE", async ({
  request,
}) => {
  const data = await (await request.get("/api/catalog")).json();
  expect(data.models.length).toBeGreaterThanOrEqual(25);
  expect(data.skills).toHaveLength(6);
  expect(data.vmcps[0].tools).toHaveLength(3);
  expect(data.policies[0].name).toBe("Default Engineering LLM Policy");
  const base = "/api/llm-gateway/";
  for (const provider of data.providerTypes) {
    const res = await request.post(base + "providers/connect", {
      data: {
        provider,
        credential: provider === "anthropic" ? "seat" : "fixture",
        base_url: "http://localhost:11434/v1",
      },
    });
    expect(res.ok()).toBeTruthy();
    const synced = await request.post(
      base + "providers/" + provider + "/sync-models",
      { data: {} },
    );
    expect((await synced.json()).models.length).toBeGreaterThan(0);
  }
  expect(
    (
      await request.post(base + "providers/connect", {
        data: { provider: "openai", api_key: "rejected" },
      })
    ).status(),
  ).toBe(400);
  const prompt = { prompt: "Hello", model: "gpt-4.1" };
  const chat = await request.post(base + "playground/chat", { data: prompt });
  expect(await chat.json()).toMatchObject({
    input_tokens: 2,
    output_tokens: 8,
    cost_usd: 0.000068,
    audit_event_id: expect.any(String),
    gateway_overhead_ms: expect.any(Number),
  });
  const stream = await request.post(base + "playground/chat", {
    data: { ...prompt, stream: true },
  });
  expect(await stream.text()).toContain("event: complete");
});
test("previews and installs tools, converts YAML, tests MCP and launches a monitored agent", async ({
  request,
}) => {
  const post = async (path: string, data: unknown) => {
    const res = await request.post("/api/" + path, { data });
    expect(res.ok(), await res.text()).toBeTruthy();
    return res.json();
  };
  const base = "mcp-gateway/",
    vmcp = base + "vmcps/default-team/";
  const p = await post(base + "connectors/discover", {
    source: "google-workspace",
  });
  expect(p.tools).toHaveLength(3);
  await post("plugins/install", { id: p.id, tools: ["find_files"] });
  const list = await post(vmcp + "mcp", {
    method: "tools/list",
    id: 1,
    jsonrpc: "2.0",
  });
  expect(list.result.tools).toHaveLength(4);
  expect(
    (
      await post(vmcp + "test-tool", {
        name: "demo__multiply",
        arguments: { a: 6, b: 7 },
      })
    ).result,
  ).toBe(42);
  expect(
    (
      await post(vmcp + "test-tool", {
        name: "demo__echo",
        arguments: { message: "hello" },
      })
    ).trace,
  ).toContain("Signed audit");
  const spec =
    "openapi: 3.1.0\npaths:\n  /items:\n    get:\n      operationId: get_items";
  const generated = await post(base + "connectors/from-openapi", {
    name: "Items",
    base_url: "https://example.test",
    spec,
  });
  const called = await post(vmcp + "test-tool", {
    name: generated.alias + "__get_items",
    arguments: {},
  });
  expect(called.result).toMatchObject({
    method: "GET",
    path: "/items",
    simulated: true,
  });
  expect(
    await (await request.get("/api/" + vmcp + "client-configs")).json(),
  ).toHaveLength(6);
  const market = await (
    await request.get("/api/plugins/marketplace?kind=skills.sh&q=meeting")
  ).json();
  expect(market.plugins).toHaveLength(1);
  await post("plugins/install", { id: "code-reviewer" });
  await post("plugins/install", { id: "guard-0" });
  const agent = await post("agents/quick-create", {
    name: "Agent",
    harness: "codex-cli",
    model: "gpt-5.3-codex",
    skills: ["code-reviewer"],
  });
  const run = await post("agents/" + agent.id + "/test-run", {
    prompt: "Hello",
  });
  expect(run.logs).toContain("Loaded code-reviewer");
  const stream = await request.post("/api/agents/" + agent.id + "/test-run", {
    data: { prompt: "Hello", stream: true },
  });
  expect(await stream.text()).toContain("event: complete");
  const tenant = await (
    await request.get("/api/catalog", { headers: { "x-demo-org": "Boreal" } })
  ).json();
  expect(tenant.agents).toHaveLength(0);
});
test("workspace runs local math and chat", async ({ page }) => {
  await page.goto("/app/mcp");
  await page.getByRole("button", { name: "Run tool" }).click();
  await expect(page.getByText(/Result · 42/)).toBeVisible();
  await page.goto("/app/llm");
  await page.getByRole("button", { name: "Send test message" }).click();
  await expect(page.getByText(/Synthetic response from gpt-4.1/)).toBeVisible();
});

test("new organizations receive defaults before their first dashboard visit", async ({
  request,
}) => {
  const data = { id: "Sample Lab", region: "EU" };
  for (let i = 0; i < 2; i++)
    expect(
      (await request.post("/api/catalog/organizations", { data })).status(),
    ).toBe(201);
  const response = await request.get("/api/catalog", {
    headers: { "x-demo-org": data.id },
  });
  const catalog = await response.json();
  expect(catalog.vmcps).toHaveLength(1);
  expect(catalog.policies).toHaveLength(1);
  expect(catalog.skills).toHaveLength(6);
  expect(catalog.models.length).toBeGreaterThanOrEqual(25);
});
