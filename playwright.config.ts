import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3218";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 2,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL, trace: "retain-on-failure" },
  webServer: {
    env: { TRACEFOLD_E2E: "1" },
    command: "npm run start -- --port 3218",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60000,
  },
});
