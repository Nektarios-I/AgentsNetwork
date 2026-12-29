import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.{test,spec}.?(c|m)[jt]s?(x)", "tests/e2e/**/*.e2e.ts"],
    // evaluation/ holds the hidden tests of the comparison; run-hidden.mjs copies them into another checkout.
    exclude: ["**/node_modules/**", "evaluation/**", "handoff/**"]
  }
});
