import { test, expect } from "@playwright/test";
test("stops and completes simulated Slack runs, reviews changes and approves a Teams card", async ({
  page,
}) => {
  await page.goto("/app/settings#automation");
  const p = page.locator("#enterprise"),
    click = (name: string) =>
      p.getByRole("button", { name, exact: true }).click();
  await click("Set up demo app");
  await click("Send mention");
  await click("Run sandbox");
  await expect(p.getByText(/Reading thread · running/)).toBeVisible();
  await click("Stop");
  await expect(p.getByText(/Stopped.*cancelled/)).toBeVisible();
  await click("Thread reply");
  await click("Run sandbox");
  await expect(p.getByText(/Simulated pull request/)).toBeVisible();
  await click("Queue review comment");
  await click("Join demo channel");
  await click("Send approval card");
  await click("Approve");
  await expect(p.locator("output")).toHaveText("Decision recorded.");
  await expect(p.getByRole("button", { name: "Deny" })).toHaveCount(0);
  await click("Admin tools");
  await click("Issue demo key");
  await click("Plan");
  await expect(p.locator("pre")).toContainText("create");
  await click("Apply");
  await click("Plan");
  await expect(p.locator("pre")).toHaveText("[]");
  await click("Revoke demo key");
  await click("Preview override");
  await click("Confirm override");
  await expect(p.locator("output")).toContainText("Override confirmed");
});
test("local REST sessions isolate configuration and MCP grants", async ({
  request,
}) => {
  const base = "/v1/admin/",
    demo = await request.post(base + "demo");
  expect(demo.status()).toBe(201);
  const { session, key, mcp } = await demo.json();
  const headers = {
    "x-demo-session": session,
    authorization: "Bearer " + key.value,
  };
  expect((await request.get(base + "usage")).status()).toBe(401);
  expect((await request.get(base + "usage", { headers })).status()).toBe(200);
  expect(
    (
      await request.post(base + "kill-switch", {
        headers,
        data: { enabled: true },
      })
    ).status(),
  ).toBe(404);
  const path = base + "connectors";
  expect(
    (
      await request.post(path, {
        headers,
        data: { id: "sample", spec: { name: "Sample" } },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await request.get(path, { headers })).ok()).toBeTruthy();
  expect(
    (
      await request.put(path + "/sample", {
        headers,
        data: { name: "Changed" },
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (await request.delete(path + "/sample", { headers })).ok(),
  ).toBeTruthy();
  expect(await (await request.get(path, { headers })).json()).toEqual([]);
  const data = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "start_onboarding" },
  };
  expect((await request.post(base + "mcp", { headers, data })).status()).toBe(
    401,
  );
  const response = await request.post(base + "mcp", {
    headers: { ...headers, authorization: "Bearer " + mcp.oauth },
    data,
  });
  expect(await response.text()).toContain("/app/settings");
});
