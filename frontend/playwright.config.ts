import { defineConfig } from "@playwright/test";

const webkit = process.env.PROF_BROWSER === "webkit";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:18763",
    trace: "retain-on-failure",
    browserName: webkit ? "webkit" : "chromium",
    channel: !webkit && process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: {
    command: "python -X utf8 tests/fixture_server.py",
    url: "http://127.0.0.1:18763/pin/",
    reuseExistingServer: !process.env.CI,
    env: { VITE_DEV_SERVER_URL: "", PYTHONUTF8: "1" },
    timeout: 120000,
  },
});
