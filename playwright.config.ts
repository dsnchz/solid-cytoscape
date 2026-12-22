import { defineConfig, devices } from "@playwright/test";

// Real rendering, sizes and gestures: what jsdom, which has no canvas and lays nothing out, cannot
// tell about a graph.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  reporter: "list",
  use: {
    baseURL: "http://localhost:4210",
    viewport: { width: 640, height: 720 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "vite --config e2e/vite.config.ts",
    url: "http://localhost:4210",
    reuseExistingServer: !process.env["CI"],
  },
});
