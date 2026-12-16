import { test, expect } from "@playwright/test";
test("provider discovery, model selection, policy save, streaming and audit drill-down", async ({
  page,
}) => {
  await page.goto("/app/llm/providers");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Connect LLM Provider");
  const modal = page.getByRole("dialog");
  await modal
    .getByRole("combobox", { name: "Provider", exact: true })
    .selectOption("claude-seat");
  await click("Test connection");
  await expect(modal.getByText("Enable models")).toBeVisible();
  await click("Connect provider");
  await expect(modal.getByRole("status")).toContainText("connected");
  await click("Close dialog");
  await page.goto("/app/llm/policies");
  await page.getByLabel("Edit policy").selectOption("");
  await page.getByLabel("Policy ID").fill("qa-policy");
  await page.getByLabel("Monthly budget").fill("1");
  await click("Save policy");
  await expect(page.locator("output")).toContainText("Policy saved");
  await page.goto("/app/llm");
  await page.getByLabel("Playground policy").selectOption("qa-policy");
  await click("Send test message");
  await page.getByText("View signed audit record").click();
  await expect(
    page.getByRole("heading", { name: "Signed audit record" }),
  ).toBeVisible();
  await expect(page.locator("pre").first()).toContainText("signature");
});
test("custom discovery, consent, tool toggling and one-use approval enforcement", async ({
  page,
  request,
}) => {
  const headers = { "x-demo-org": "Boreal" };
  const post = (path: string, data: unknown) =>
    request.post("/api/" + path, { data, headers });
  await page.addInitScript(() =>
    sessionStorage.setItem("demo.catalog.org", "Boreal"),
  );
  await page.goto("/app/mcp");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Add Custom MCP");
  await click("Discover Tools");
  await click("Save and attach");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Attached",
  );
  await click("Close dialog");
  await page.getByLabel("Require single-use approval").check();
  await click("Save bundle settings");
  await click("Request approval");
  await click("Approve");
  await click("Run tool");
  await expect(page.getByText(/Result · 42/)).toBeVisible();
  const input = { name: "demo__add", arguments: { a: 1, b: 2 } };
  const { id } = await (await post("workspace/request", input)).json();
  await post("workspace/decide", { id, allow: true });
  const run = () =>
    post("mcp-gateway/vmcps/default-team/test-tool", {
      ...input,
      approval: id,
    });
  expect((await run()).ok()).toBeTruthy();
  expect((await run()).ok()).toBeFalsy();
  await post("workspace/bundle", {
    approval: false,
    ttl: 30,
    rate: 120,
    period: "minute",
  });
  await post("workspace/toggle", { name: "demo__add", enabled: false });
  expect((await run()).ok()).toBeFalsy();
  await post("workspace/toggle", { name: "demo__add", enabled: true });
});
test("creates a coworker with pinned workflow and streams steps into monitor", async ({
  page,
}) => {
  await page.goto("/app/agents");
  await page.getByLabel("code-reviewer version").selectOption("pinned");
  await page.getByLabel("Slack", { exact: true }).check();
  await page.getByRole("button", { name: "Create agent", exact: true }).click();
  await page.getByLabel("Simulated trigger").last().selectOption("Slack");
  await page.getByRole("button", { name: "Run Test Prompt" }).last().click();
  await expect(page.locator("pre[aria-live]").last()).toContainText(
    "Completed",
  );
  await page.goto("/app/monitor");
  await expect(page.getByText(/Slack · Started/).first()).toBeVisible();
  await page
    .getByRole("button", { name: "Install Coding-Agent Hooks" })
    .click();
  await page.getByRole("button", { name: "Generate setup" }).click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText("Intune");
  await page.getByRole("button", { name: "Send test hook" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Hook received",
  );
});
test("serves real controls instead of placeholder cards at every module route", async ({
  page,
}) => {
  const { appRoutes } = await import("../../src/lib/routes");
  for (const r of appRoutes.filter((r) => r.module)) {
    await page.goto(r.path);
    await expect(page.getByLabel("Demo organization")).toBeVisible();
    await expect(page.locator(".preview-surface")).toHaveCount(0);
  }
});

test("hosted fixtures require one-time submissions and policies enforce overrides and grants", async ({
  request,
}) => {
  const org = "Workshop";
  await request.post("/api/catalog/organizations", {
    data: { id: org, region: "US" },
  });
  const post = (path: string, data: unknown) =>
    request.post("/api/" + path, { headers: { "x-demo-org": org }, data });
  const catalog = async () =>
    (
      await request.get("/api/catalog", { headers: { "x-demo-org": org } })
    ).json();
  const config = {
    name: "Sample",
    source: "demo/container:1",
    hosted: true,
    auth: "None",
    globalEnv: ["TOKEN"],
    personalEnv: ["USER"],
    network: true,
    preview: false,
    tools: ["search"],
  };
  const result = await post("workspace/custom", config);
  expect(result.ok(), await result.text()).toBeTruthy();
  const { alias } = await result.json();
  const { hosted, policies } = await catalog();
  const run = () =>
    post("mcp-gateway/vmcps/default-team/test-tool", {
      name: alias + "__search",
      arguments: { query: "demo" },
    });
  expect((await run()).ok()).toBeFalsy();
  for (const name of ["TOKEN", "USER"]) {
    const { link } = await (
      await post("workspace/link", { id: hosted[0].id, name })
    ).json();
    expect((await post("workspace/submit", { link })).ok()).toBeTruthy();
    expect((await post("workspace/submit", { link })).ok()).toBeFalsy();
  }
  const reply = await run();
  expect(reply.ok(), await reply.text()).toBeTruthy();
  const chat = () =>
    post("llm-gateway/playground/chat", {
      prompt: "Hello",
      model: "gpt-4.1",
      caller: "morgan",
    });
  expect((await chat()).ok()).toBeTruthy();
  expect(
    (
      await post("workspace/policy", {
        ...policies[0],
        overrides: { morgan: 0 },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await (await chat()).json()).error).toMatch(/budget/);
  await post("workspace/policy", {
    ...policies[0],
    access: { river: "can_edit" },
  });
  expect((await (await chat()).json()).error).toMatch(/access/);
  await post("workspace/bundle", {
    rate: 1,
    period: "hour",
    approval: false,
    ttl: 30,
  });
  expect((await run()).ok()).toBeTruthy();
  expect((await (await run()).json()).error).toMatch(/rate limit/);
});
test("marketplace activates middleware, saves a workflow and updates a simulated repository", async ({
  page,
}) => {
  await page.goto("/app/agents/skills");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Write Skill");
  await click("Save skill");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "demo-summary added",
  );
  await click("Close dialog");
  await click("Sync GitHub");
  await click("Sync sample repository");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Synced",
  );
  await click("Close dialog");
  await page.getByRole("searchbox").fill("Teleskope");
  await click("Activate Teleskope");
  await click("Test sandbox");
  await click("Run middleware");
  await expect(page.getByRole("dialog").locator("pre")).toContainText("allow");
});

test("long model names stay inside narrow workspace cards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["llm", "llm/policies", "agents", "identities"]) {
    await page.goto("/app/" + path);
    await expect(page.getByLabel("Demo organization")).toBeVisible();
    const card = page.locator(".enterprise.ui-card");
    expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
});
