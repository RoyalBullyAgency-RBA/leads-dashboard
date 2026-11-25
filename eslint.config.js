import { existsSync } from "node:fs";
import { join } from "node:path";
import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// ESLint reads this file without being told to, and hides every problem it lists.
if (existsSync(join(import.meta.dirname, "eslint-suppressions.json"))) {
  throw new Error("Fix the problems instead of listing them in eslint-suppressions.json.");
}

const TEXT_ONLY_SPEC = "e2e/example.spec.ts";
if (existsSync(join(import.meta.dirname, TEXT_ONLY_SPEC))) {
  throw new Error(`The typed rules are off for ${TEXT_ONLY_SPEC}. Give the spec another name.`);
}

// ESLint replaces a rule's options when a later block sets it again, so each block that sets
// `no-restricted-syntax` lists every restriction its files need.
const typeEscapes = [
  {
    selector: ":matches(VariableDeclarator, PropertyDefinition, AccessorProperty)[definite=true]",
    message: "Assign the value instead of asserting with `!` that it is assigned.",
  },
];

const skippedTests = [
  {
    selector:
      "MemberExpression:matches([property.name=/^(only|skip|todo|fixme|fails)$/], [property.value=/^(only|skip|todo|fixme|fails)$/])",
    message: "Every test runs.",
  },
  {
    selector: "ObjectPattern > Property[key.name=/^(only|skip|todo|fixme|fails|skipIf|runIf)$/]",
    message: "Every test runs.",
  },
  {
    selector:
      "CallExpression > ObjectExpression > Property:matches([key.name=/^(only|skip|todo|fails)$/], [key.value=/^(only|skip|todo|fails)$/])",
    message: "Every test runs.",
  },
  {
    selector:
      'MemberExpression[object.name=/^(test|it)$/]:matches([property.name="fail"], [property.value="fail"])',
    message: "A test that is expected to fail hides what it tests.",
  },
];

const conditionalTests = [
  {
    selector:
      "MemberExpression:matches([property.name=/^(skipIf|runIf)$/], [property.value=/^(skipIf|runIf)$/])",
    message: "Every test runs.",
  },
];

// A write arrives after the click that sent it, so a spec must wait for it.
const unawaitedWrites = [
  // `writes` and `functionCalls` are only ever read to assert on, so anywhere but a wait.
  {
    selector:
      'MemberExpression:matches([property.name=/^(writes|functionCalls)$/], [property.value=/^(writes|functionCalls)$/]):not(CallExpression[callee.property.name="poll"] *)',
    message:
      "Wait for the fake backend: `await expect.poll(() => backend.writes)…`, after a UI state that only appears once a write would have answered.",
  },
  // `tables` is also how a test sets rows up, so only in an expect or kept in a variable.
  {
    selector:
      ':matches(CallExpression[callee.name="expect"], CallExpression[callee.property.name="soft"], VariableDeclarator, AssignmentExpression[left.type="Identifier"]) MemberExpression:matches([property.name="tables"], [property.value="tables"]):not(CallExpression[callee.property.name="poll"] *)',
    message:
      "Wait for the fake backend: `await expect.poll(() => backend.tables.…)…`, not `expect(backend.tables.…)` or a copy kept to assert on.",
  },
  {
    selector:
      "ObjectPattern > Property:matches([key.name=/^(writes|functionCalls|tables)$/], [key.value=/^(writes|functionCalls|tables)$/])",
    message:
      "Wait for the fake backend: `await expect.poll(() => backend.writes)…`, not a destructured copy.",
  },
];

export default defineConfig(
  globalIgnores([
    ".nitro",
    ".output",
    // .scratch holds one-off scripts and records, not app code.
    ".scratch",
    ".tanstack",
    ".vinxi",
    ".wrangler",
    "dist",
    "dist-ssr",
    "drizzle/migrations",
    "playwright-report",
    "src/integrations/supabase",
    "src/routeTree.gen.ts",
    "test-results",
  ]),
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-check": true, "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as" }],
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-shadow": ["error", { hoist: "all" }],
      "@typescript-eslint/no-unsafe-type-assertion": "error",
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/strict-boolean-expressions": [
        "error",
        { allowNumber: false, allowString: false },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        {
          allowDefaultCaseForExhaustiveSwitch: false,
          considerDefaultExhaustiveForUnions: false,
          requireDefaultForNonUnion: true,
        },
      ],
      eqeqeq: "error",
      // typescript-eslint turns the next four on for TypeScript files only.
      "no-var": "error",
      "prefer-const": "error",
      "prefer-rest-params": "error",
      "prefer-spread": "error",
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
      "no-restricted-syntax": ["error", ...typeEscapes],
      "no-warning-comments": ["error", { location: "anywhere", terms: ["prettier-ignore"] }],
    },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    // TypeScript reads JSDoc types in JavaScript, where a cast gets past the typed rules. Every JSDoc
    // tag needs an at sign, so a JavaScript comment has none; write types in a TypeScript file.
    files: ["**/*.{js,jsx,mjs,cjs}"],
    rules: {
      "no-warning-comments": ["error", { location: "anywhere", terms: ["prettier-ignore", "@"] }],
    },
  },
  {
    files: ["supabase/functions/**/*.ts"],
    languageOptions: { parserOptions: { project: "./tsconfig.functions.json" } },
  },
  {
    // A smaller project than tsconfig.json, which checks these files too, so that
    // src/test/e2e-backend-reads.test.ts doesn't wait for all of src.
    files: ["e2e/**/*.ts"],
    languageOptions: { parserOptions: { project: "./tsconfig.e2e.json" } },
  },
  {
    // That test lints text under this name. No project can include a file that doesn't exist.
    files: [TEXT_ONLY_SPEC],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [
      reactHooks.configs.flat["recommended-latest"],
      reactRefresh.configs.recommended,
      jsxA11y.flatConfigs.strict,
    ],
    rules: {
      "react-hooks/exhaustive-deps": "error",
      "react-hooks/incompatible-library": "error",
      "react-hooks/unsupported-syntax": "error",
    },
  },
  {
    // TanStack Router requires a route file to export `Route` beside its components.
    files: ["src/routes/**/*.tsx"],
    rules: { "react-refresh/only-export-components": ["error", { allowExportNames: ["Route"] }] },
  },
  {
    files: [
      "**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
      "src/test/**/*.{ts,tsx}",
      "e2e/**/*.ts",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...typeEscapes, ...skippedTests, ...conditionalTests],
    },
  },
  {
    // These tests need Docker.
    files: ["src/test/callsling-relay-apache.test.ts"],
    rules: { "no-restricted-syntax": ["error", ...typeEscapes, ...skippedTests] },
  },
  {
    files: ["e2e/**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...typeEscapes,
        ...skippedTests,
        ...conditionalTests,
        ...unawaitedWrites,
      ],
    },
  },
  eslintPluginPrettier,
  // eslint-config-prettier turns this off, but it catches bugs and code formatted by Prettier passes.
  { rules: { "no-unexpected-multiline": "error" } },
);
