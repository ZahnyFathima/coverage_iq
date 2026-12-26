import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";
config({ path: ".env.local", quiet: true });
process.env.STRIPE_WEBHOOK_SECRET = "whsec_e2e";
/** The app under test runs on :3001 against the local Supabase and stripe-mock, never the real Stripe. */
export default defineConfig({
  testDir: "tests/e2e", fullyParallel: true, workers: 2, timeout: 150_000, expect: { timeout: 20_000 }, reporter: "line",
  use: { baseURL: "http://localhost:3001", trace: "retain-on-failure", storageState: { cookies: [{ name: "nointro", value: "1", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }, { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 375, height: 800 } } }],
  webServer: [{ command: "node tests/e2e/fake-ai.mjs", url: "http://localhost:3002", reuseExistingServer: true }, { command: "npx next start -p 3001", url: "http://localhost:3001/sign-in", reuseExistingServer: true, env: { APP_URL: "http://localhost:3001", STRIPE_SECRET_KEY: "sk_test_mock", STRIPE_API_BASE: "http://localhost:12111", STRIPE_WEBHOOK_SECRET: "whsec_e2e", AI_PROVIDER: "openai", AI_API_KEY: "test", AI_MODEL: "fake", AI_BASE_URL: "http://localhost:3002/v1" } }],
});
