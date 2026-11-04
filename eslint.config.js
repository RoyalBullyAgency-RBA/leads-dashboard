import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // .scratch holds one-off scripts and records, not app code.
  { ignores: ["dist", ".output", ".vinxi", "src/integrations/supabase", ".scratch"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  // #133: a browser test reads what the fake backend recorded only by waiting for it, as a write
  // arrives some time after the click that sent it. Read straight after, it raced on main.
  {
    files: ["e2e/**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        // `writes` and `functionCalls` are only ever read to assert on, so anywhere but a wait.
        {
          selector:
            'MemberExpression:matches([property.name=/^(writes|functionCalls)$/], [property.value=/^(writes|functionCalls)$/]):not(CallExpression[callee.property.name="poll"] *)',
          message:
            "Wait for the fake backend: `await expect.poll(() => backend.writes)…`, after a UI state that only appears once a write would have answered (#133).",
        },
        // `tables` is also how a test sets rows up, so only in an expect or kept in a variable.
        {
          selector:
            ':matches(CallExpression[callee.name="expect"], CallExpression[callee.property.name="soft"], VariableDeclarator, AssignmentExpression[left.type="Identifier"]) MemberExpression:matches([property.name="tables"], [property.value="tables"]):not(CallExpression[callee.property.name="poll"] *)',
          message:
            "Wait for the fake backend: `await expect.poll(() => backend.tables.…)…`, not `expect(backend.tables.…)` or a copy kept to assert on (#133).",
        },
        {
          selector:
            "ObjectPattern > Property:matches([key.name=/^(writes|functionCalls|tables)$/], [key.value=/^(writes|functionCalls|tables)$/])",
          message:
            "Wait for the fake backend: `await expect.poll(() => backend.writes)…`, not a destructured copy (#133).",
        },
      ],
    },
  },
  eslintPluginPrettier,
);
