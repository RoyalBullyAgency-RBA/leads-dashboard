import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    // On a busy machine a jsdom test has taken over 5 s and `docker rm` in a hook over 10 s,
    // vitest's defaults. Half the cores leaves room for the rest of the machine.
    maxWorkers: "50%",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // The check runs each as its own part, so a change to the app doesn't rerun the strict
    // tooling's tests, and the reverse.
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.{test,spec}.{ts,tsx}", "scripts/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: { name: "strict", environment: "node", include: ["strict/**/*.test.ts"] },
      },
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
