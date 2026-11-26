import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "strict/**/*.test.ts", "scripts/**/*.test.ts"],
    // On a busy machine a jsdom test has taken over 5 s and `docker rm` in a hook over 10 s,
    // vitest's defaults. Half the cores leaves room for the rest of the machine.
    maxWorkers: "50%",
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
