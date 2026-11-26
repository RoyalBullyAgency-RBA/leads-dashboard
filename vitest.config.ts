import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "strict/**/*.test.ts"],
    // On a busy machine a jsdom test has taken over 5 s, vitest's default.
    // Half the cores leaves room for the rest of the machine; a slow test still fails at 30 s.
    maxWorkers: "50%",
    testTimeout: 30_000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
