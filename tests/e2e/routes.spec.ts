import { expect, test } from "@playwright/test";
import { appRoutes, publicRoutes } from "../../src/lib/routes";

for (const route of [...publicRoutes, ...appRoutes]) {
  test(`${route.path} renders in its intended shell`, async ({ page }) => {
    const response = await page.goto(route.path);
    expect(response?.status()).toBe(200);
    const inApp = route.path === "/app" || route.path.startsWith("/app/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      route.path === "/" ? /Your agents,\s*under control\./ : route.title,
    );
    await expect(
      page.getByRole("navigation", {
        name: inApp ? "Workspace" : "Primary",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", {
        name: inApp ? "Primary" : "Workspace",
        exact: true,
      }),
    ).toHaveCount(0);
  });
}

test("unknown paths render true 404 responses", async ({ request }) => {
  for (const path of [
    "/unknown-module",
    "/app/unknown-module",
    "/app/llm/unknown",
    "/customer-stories",
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
});
