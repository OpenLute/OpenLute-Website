import { defineConfig } from "vitest/config";

// The site is served from the root of openlute.com (see public/CNAME).
const base = process.env.VITE_BASE_PATH ?? "/";

export default defineConfig({
  base,
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
