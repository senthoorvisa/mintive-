import { test, expect } from "@playwright/test";
test("creates and revokes a workload in its dedicated gateway", async ({
  page,
}) => {
  await page.goto("/app/settings#workloads");
  const panel = page.locator("#enterprise");
  await panel.getByRole("button", { name: "Create workload" }).click();
  await panel.getByRole("button", { name: "Issue sample handle" }).click();
  await panel.getByRole("button", { name: "Hide handle" }).click();
  await panel.getByRole("button", { name: "Run workload call" }).click();
  await expect(panel.locator("output")).toContainText("tokenLifetime");
  await panel.getByRole("button", { name: "Deactivate workload" }).click();
  await panel.getByRole("button", { name: "Run workload call" }).click();
  await expect(panel.locator("output")).toContainText("revoked");
});
test("imports and syncs a skill, then triages a labeled screening fixture", async ({
  page,
}) => {
  await page.goto("/app/settings#skills");
  const p = page.locator("#enterprise");
  await p.getByRole("button", { name: "Import catalog entry" }).click();
  await p
    .getByRole("button", { name: "Sync next repository revision" })
    .click();
  await expect(p.getByText(/v2/).first()).toBeVisible();
  await p.getByRole("button", { name: "Patch Guard", exact: true }).click();
  await p.getByLabel("Organization mode").selectOption("monitoring");
  await p.getByRole("button", { name: "Screen sample" }).click();
  await expect(p.locator("output")).toHaveText("would_block");
  await p.getByRole("button", { name: "Mark benign" }).first().click();
  await expect(
    p.getByText("No open injection findings in this period."),
  ).toBeVisible();
});
test("runs a middleware template in the local browser worker", async ({
  page,
}) => {
  await page.goto("/app/settings#policies");
  const p = page.locator("#enterprise");
  await p.getByRole("button", { name: "Middleware", exact: true }).click();
  await p.getByRole("button", { name: "Save policy" }).click();
  await p.getByRole("button", { name: "Dry run" }).click();
  await expect(p.locator("output")).toContainText('"action": "allow"');
  await p.getByLabel("Starter template").selectOption("2");
  await p.getByRole("button", { name: "Save policy" }).click();
  await p.getByLabel("Provider fixture").selectOption("flagged");
  await p.getByRole("button", { name: "Dry run" }).click();
  await expect(p.locator("output")).toContainText('"action": "mask"');
});
