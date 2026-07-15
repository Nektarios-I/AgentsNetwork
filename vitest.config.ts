import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.{test,spec}.?(c|m)[jt]s?(x)", "tests/e2e/**/*.e2e.ts"],
    exclude: ["**/node_modules/**"]
  }
});
