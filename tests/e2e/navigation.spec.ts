import { expect, test } from "@playwright/test";

test("a public launch enters the local workspace directly", async ({
  page,
  baseURL,
}) => {
  const external = new Set<string>();
  page.on("request", (req) => {
    if (req.url().startsWith("http") && new URL(req.url()).origin !== baseURL)
      external.add(req.url());
  });
  await page.goto("/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Launch demo" })
    .click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Local demo", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Workspace", exact: true })
    .getByRole("link", { name: "MCP Gateway" })
    .click();
  await page
    .getByRole("navigation", { name: "MCP Gateway pages" })
    .getByRole("link", { name: "Registry" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Registry", exact: true }),
  ).toBeVisible();
  expect([...external]).toEqual([]);
});

test("keyboard navigation opens a public product page", async ({ page }) => {
  await page.goto("/");
  const platform = page.getByRole("button", { name: "Platform", exact: true });
  await platform.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "MCP Gateway" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/mcp-gateway$/);
});

test("appearance is local and persists after reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/app/settings");
  await page.getByText("Dark", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await page.getByText("System", { exact: true }).click();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
});

test("appearance still works when local storage is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Storage unavailable");
      },
    }),
  );
  await page.goto("/app/settings");
  await page.getByText("Dark", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
});

test("mobile navigation supports dismissal and section links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open navigation" });
  await menu.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Launch demo" })
    .click();
  await menu.click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Patch Guard" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Patch Guard pages" })
    .getByRole("link", { name: "Review Queue" })
    .click();
  await expect(page).toHaveURL(/\/app\/patch-guard\/review$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
