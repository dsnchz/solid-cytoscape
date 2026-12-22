import { defineConfig, devices } from "@playwright/test";

const viewport = { width: 640, height: 720 };

// Real rendering, sizes and gestures: what jsdom, which has no canvas and lays nothing out, cannot
// tell about a graph.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  reporter: "list",
  use: {
    baseURL: "http://localhost:4210",
    trace: "retain-on-failure",
  },
  // One viewport for all: the devices' own is larger, and the tests aim at pixels.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport } },
  ],
  webServer: {
    command: "vite --config e2e/vite.config.ts",
    url: "http://localhost:4210",
    reuseExistingServer: !process.env["CI"],
  },
});
