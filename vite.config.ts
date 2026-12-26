import { defineConfig } from "vitest/config";

const base =
  process.env.VITE_BASE_PATH ??
  (process.env.GITHUB_PAGES === "true" ? "/openlute-config-params/" : "/");

export default defineConfig({
  base,
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
