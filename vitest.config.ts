import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { everyTestRuns } from "./vitest.every-test-runs";

export default defineConfig({
  plugins: [react(), everyTestRuns()],
  test: {
    environment: "jsdom",
    globals: true,
    allowOnly: false,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
