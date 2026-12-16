import { test, expect } from "@playwright/test";
test("configures and invokes a namespaced tool in the virtual MCP store", async ({
  page,
}) => {
  await page.goto("/app/settings#store");
  const panel = page.locator("#enterprise");
  await panel
    .getByRole("button", { name: "Create virtual MCP", exact: true })
    .click();
  await panel.getByRole("button", { name: "Install notes fixture" }).click();
  await panel
    .getByRole("button", { name: "Attach connector", exact: true })
    .click();
  await panel.getByRole("button", { name: "Publish manifest" }).click();
  await panel.getByRole("button", { name: "Invoke tool" }).click();
  await expect(panel.locator("pre")).toContainText("notes__read");
  await panel.getByText("Interactive OAuth simulation").click();
  await panel.getByRole("button", { name: "Register demo client" }).click();
  await panel.getByRole("button", { name: "Run PKCE exchange" }).click();
  await expect(panel.locator("output")).toContainText("exchanged once");
});
test("submits a hosted environment fixture through a separate one-time browser form", async ({
  page,
  context,
}) => {
  await page.goto("/app/settings#hosted");
  const panel = page.locator("#enterprise");
  await panel
    .getByRole("button", { name: "Add sample hosted connector" })
    .click();
  await panel.getByRole("button", { name: "Stage revision" }).click();
  await panel.getByRole("button", { name: "Pass health check" }).click();
  await panel.getByRole("button", { name: "Create submission link" }).click();
  const opened = context.waitForEvent("page");
  await panel
    .getByRole("link", { name: "Open one-time submission form" })
    .click();
  const form = await opened;
  await form.getByRole("button", { name: "Submit generated fixture" }).click();
  await expect(
    form.getByText("Synthetic environment value submitted."),
  ).toBeVisible();
  await form.getByRole("button", { name: "Submit generated fixture" }).click();
  await expect(form.getByText(/already used/)).toBeVisible();
});
