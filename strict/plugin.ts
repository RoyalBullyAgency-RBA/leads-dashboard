// ESLint's types and typescript-eslint's disagree about a rule's context, so the plugin is typed
// the way typescript-eslint types its own: by name only.
import type { CompatiblePlugin } from "typescript-eslint";
import { checkedParameters } from "./checked-parameters.ts";
import { checkedTypeArguments } from "./checked-type-arguments.ts";
import { noSuppressions } from "./no-suppressions.ts";

const plugin = {
  meta: { name: "strict" },
  rules: {
    "checked-parameters": checkedParameters,
    "checked-type-arguments": checkedTypeArguments,
    "no-suppressions": noSuppressions,
  },
};
export const strictPlugin: CompatiblePlugin = plugin;
