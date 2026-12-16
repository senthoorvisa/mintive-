import { test, expect } from "@playwright/test";
test("correlates inference and hook activity and processes a coworker run", async ({
  page,
}) => {
  await page.goto("/app/settings#inference");
  const p = page.locator("#enterprise");
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await p.getByLabel("Enable LLM gateway").check();
  await click("Save LLM policy");
  await click("Send sample request");
  await expect(p.locator("output")).toContainText("Inference fixture complete");
  await click("Monitor hooks");
  await click("Rotate sample hook key");
  await click("Replay hook");
  await expect(p.locator("output")).toContainText("allow");
  await click("Activity explorer");
  await expect(p.getByText(/llm.inference · morgan/)).toBeVisible();
  await expect(p.getByText(/12 reported tokens/)).toBeVisible();
  await click("Coworker studio");
  await click("Create coworker");
  await click("Queue sample run");
  await click("Process next run");
  await expect(p.locator("output")).toHaveText("succeeded");
});
