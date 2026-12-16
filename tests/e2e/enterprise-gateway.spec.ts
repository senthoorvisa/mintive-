import { test, expect } from "@playwright/test";
test("registers and invokes a local provider-backed connector, verifies and exports its signed record", async ({
  page,
}) => {
  await page.goto("/app/settings");
  const panel = page.locator("#enterprise");
  await panel.getByRole("button", { name: "Connectors", exact: true }).click();
  await panel.getByRole("button", { name: "Register provider" }).click();
  await panel
    .getByLabel("Authentication mode")
    .selectOption("External provider");
  await panel.getByLabel("Registered provider").selectOption({ index: 1 });
  await panel.getByRole("button", { name: "Install connector" }).click();
  await panel.getByRole("button", { name: "Run sample call" }).click();
  await expect(panel.locator("output")).toContainText("Signed for 120 seconds");
  await panel.getByRole("button", { name: "Audit and exports" }).click();
  await panel.getByLabel("Amazon S3", { exact: true }).check();
  await panel.getByRole("button", { name: "Capture sample event" }).click();
  await panel.getByRole("button", { name: "Verify signatures" }).click();
  await expect(panel.locator("output")).toContainText("signatures verified");
  await panel
    .getByRole("button", { name: "Advance five minutes and process exports" })
    .click();
  const file = page.waitForEvent("download");
  await panel
    .getByRole("button", { name: "Download Amazon S3 preview" })
    .click();
  expect((await file).suggestedFilename()).toMatch(/\.jsonl\.gz$/);
});
