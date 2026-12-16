import { test, expect } from "@playwright/test";

test("enterprise simulation isolates tenant settings, directory events, access decisions and custody", async ({
  page,
}) => {
  await page.goto("/app/settings");
  const panel = page.locator("#enterprise");
  await panel.getByRole("button", { name: "Identity", exact: true }).click();
  await panel.getByRole("button", { name: "Register domain" }).click();
  await panel.getByRole("button", { name: "Use sample TXT" }).click();
  await panel.getByRole("button", { name: "Verify TXT" }).click();
  await expect(panel.getByRole("status").last()).toHaveText(
    "Sample TXT verified.",
  );
  await panel.getByRole("button", { name: "Directory", exact: true }).click();
  await panel.getByRole("button", { name: "Replay sync event" }).click();
  await expect(panel.locator("output")).toContainText("201");
  await panel.getByRole("button", { name: "Access", exact: true }).click();
  await panel.getByLabel("Engineering · Group").check();
  await panel.getByRole("button", { name: "can edit" }).click();
  await expect(panel.getByText(/Morgan · can_edit/)).toBeVisible();
  await panel.getByRole("button", { name: "Vault", exact: true }).click();
  await panel.getByRole("button", { name: "Enable CMEK" }).click();
  await panel.getByRole("button", { name: "Save sample A" }).click();
  await expect(panel.getByText("Key scope · cmek")).toBeVisible();
  await panel.getByRole("combobox", { name: /^Organization/ }).selectOption("1");
  await expect(panel.getByText("Key scope · Empty")).toHaveCount(3);
});
