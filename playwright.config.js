import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 1280, height: 1000 },
  },
  projects: [{
    name: "chromium",
    testIgnore: /safari\.spec\.js/,
    use: { browserName: "chromium", launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  }, {
    // Safari's engine handles audio differently, and phones run it, so those checks run there too.
    name: "webkit",
    testMatch: /(safari|audio|mobile|scores|online)\.spec\.js/,
    use: { browserName: "webkit" },
  }],
  webServer: [{
    command: "npm run dev -- --host 127.0.0.1 --strictPort --open false",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
  }, {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  }],
});
