// ESLint's types and typescript-eslint's disagree about a rule's context, so the plugin is typed
// the way typescript-eslint types its own: by name only.
import type { CompatiblePlugin } from "typescript-eslint";
import { noSuppressions } from "./no-suppressions.ts";

const plugin = {
  meta: { name: "strict" },
  rules: {
    "no-suppressions": noSuppressions,
  },
};
export const strictPlugin: CompatiblePlugin = plugin;
