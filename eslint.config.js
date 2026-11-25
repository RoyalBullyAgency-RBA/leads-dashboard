import { existsSync } from "node:fs";
import { builtinModules } from "node:module";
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
  {
    selector: ":matches(PropertyDefinition, AccessorProperty)[declare=true]",
    message: "`declare` asserts that the property is assigned. Assign it.",
  },
  {
    selector: ":matches(VariableDeclaration, ClassDeclaration)[declare=true]",
    message: "`declare` invents a value that nothing checks.",
  },
  {
    selector: "TSModuleDeclaration :matches(VariableDeclaration, ClassDeclaration)",
    message: "An ambient declaration invents a value that nothing checks.",
  },
  {
    selector: 'TSModuleDeclaration[id.type="Literal"]',
    message: "A module declaration invents types that nothing checks.",
  },
  {
    selector: "TSDeclareFunction, MethodDefinition > TSEmptyBodyFunctionExpression",
    message: "TypeScript barely checks an overload or ambient function against what runs.",
  },
  // `consistent-type-assertions` looks only at a literal written directly before `as`.
  {
    selector:
      "TSAsExpression > :matches(ConditionalExpression, LogicalExpression, SequenceExpression, AssignmentExpression, AwaitExpression[argument.type=/^(Object|Array)Expression$/]):has(ObjectExpression, ArrayExpression)",
    message: "Asserting over a literal hides its misspelled properties. Annotate it.",
  },
  {
    selector:
      'TSAsExpression > :matches(TSSatisfiesExpression, TSAsExpression[typeAnnotation.typeName.name="const"])',
    message: "Asserting over a literal hides its misspelled properties. Annotate it.",
  },
  // `no-restricted-globals` sees `self.name` and `globalThis.name`, but not a copy of either.
  {
    selector: "VariableDeclarator[init.name=/^(globalThis|self)$/]",
    message: "Name each global where it is used, so that lint can check the runtime has it.",
  },
  {
    selector: 'ImportExpression[source.value="vitest/globals"]',
    message: "This gives every file in the project Vitest's globals.",
  },
];

const declarationFiles = [
  {
    selector: "Program",
    message: "`skipLibCheck` skips declaration files. Write the types in a `.ts` file.",
  },
];

const nodeImports = [
  {
    selector: "ImportExpression[source.value=/^(node:|vitest)/]",
    message: "A browser has neither Node's modules nor Vitest.",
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

const restrictedPaths = [
  {
    name: "server-only",
    message:
      "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
  },
  {
    name: "vitest/globals",
    message: "This gives every file in the project Vitest's globals. Import from `vitest`.",
  },
];
const restrictedPatterns = [
  { regex: "(^|/)\\.scratch/", message: "Lint skips `.scratch`." },
  {
    regex: "\\.d\\.[cm]?[tj]s$",
    message: "`skipLibCheck` skips declaration files. Write the types in a `.ts` file.",
  },
];

const nodeOnlyGlobals = Object.keys(globals.node).filter((name) => !(name in globals.browser));
const browserOnlyGlobals = Object.keys(globals.browser).filter((name) => !(name in globals.node));

// What TypeScript's WebWorker library declares and Deno's main isolate lacks, found by looking up
// every declared name in Deno. `location` exists but is undefined.
const workerOnlyGlobals = `
  AudioData AudioDecoder AudioEncoder cancelAnimationFrame CanvasGradient CanvasPattern Client
  Clients CookieStore CookieStoreManager crossOriginIsolated CSSImageValue CSSKeywordValue
  CSSMathClamp CSSMathInvert CSSMathMax CSSMathMin CSSMathNegate CSSMathProduct CSSMathSum
  CSSMathValue CSSMatrixComponent CSSNumericArray CSSNumericValue CSSPerspective CSSRotate
  CSSScale CSSSkew CSSSkewX CSSSkewY CSSStyleValue CSSTransformComponent CSSTransformValue
  CSSTranslate CSSUnitValue CSSUnparsedValue CSSVariableReferenceValue
  DedicatedWorkerGlobalScope DOMStringList EncodedAudioChunk EncodedVideoChunk
  ExtendableCookieChangeEvent ExtendableEvent ExtendableMessageEvent FetchEvent FileList
  FileReaderSync FileSystemDirectoryHandle FileSystemFileHandle FileSystemHandle
  FileSystemSyncAccessHandle FileSystemWritableFileStream FontFace FontFaceSet
  FontFaceSetLoadEvent fonts IDBCursor IDBCursorWithValue IDBDatabase IDBFactory IDBIndex
  IDBKeyRange IDBObjectStore IDBOpenDBRequest IDBRequest IDBTransaction IDBVersionChangeEvent
  ImageDecoder ImageTrack ImageTrackList importScripts indexedDB isSecureContext location
  MediaCapabilities MediaSourceHandle MediaStreamTrackProcessor NavigationPreloadManager
  Notification NotificationEvent OffscreenCanvasRenderingContext2D onlanguagechange onmessage
  onmessageerror onoffline ononline onrejectionhandled onrtctransform origin Path2D
  PerformanceResourceTiming PerformanceServerTiming Permissions PermissionStatus postMessage
  PushEvent PushManager PushMessageData PushSubscription PushSubscriptionChangeEvent
  PushSubscriptionOptions Report ReportBody ReportingObserver requestAnimationFrame
  RTCDataChannel RTCEncodedAudioFrame RTCEncodedVideoFrame RTCRtpScriptTransformer
  RTCTransformEvent SecurityPolicyViolationEvent ServiceWorker ServiceWorkerContainer
  ServiceWorkerGlobalScope ServiceWorkerRegistration SharedWorkerGlobalScope StorageManager
  StylePropertyMapReadOnly TextMetrics VideoColorSpace VideoDecoder VideoEncoder VideoFrame
  WebGL2RenderingContext WebGLActiveInfo WebGLBuffer WebGLContextEvent WebGLFramebuffer
  WebGLProgram WebGLQuery WebGLRenderbuffer WebGLRenderingContext WebGLSampler WebGLShader
  WebGLShaderPrecisionFormat WebGLSync WebGLTexture WebGLTransformFeedback WebGLUniformLocation
  WebGLVertexArrayObject WebTransport WebTransportBidirectionalStream
  WebTransportDatagramDuplexStream WebTransportError WindowClient WorkerGlobalScope
  WorkerLocation WorkerNavigator XMLHttpRequest XMLHttpRequestEventTarget XMLHttpRequestUpload
`
  .trim()
  .split(/\s+/);

// A rule option per runtime; `checkGlobalObject` covers `self.name` and `globalThis.name`.
const notInDeno = {
  globals: workerOnlyGlobals.map((name) => ({ name, message: "Deno doesn't have it." })),
  checkGlobalObject: true,
};
const notInBrowsers = {
  globals: nodeOnlyGlobals.map((name) => ({ name, message: "A browser doesn't have it." })),
  checkGlobalObject: true,
};
const notOnServer = {
  globals: browserOnlyGlobals.map((name) => ({ name, message: "The server doesn't have it." })),
  checkGlobalObject: true,
};

const SERVER_ENTRIES = ["src/server.ts", "src/start.ts", "src/**/*.server.{ts,tsx}"];
const TESTS = ["src/**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}", "src/test/**/*"];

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
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        {
          arrayLiteralTypeAssertions: "never",
          assertionStyle: "as",
          objectLiteralTypeAssertions: "never",
        },
      ],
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
      // A `lib` or `types` reference adds globals to the whole project.
      "@typescript-eslint/triple-slash-reference": [
        "error",
        { lib: "never", path: "never", types: "never" },
      ],
      eqeqeq: "error",
      // typescript-eslint turns the next four on for TypeScript files only.
      "no-var": "error",
      "prefer-const": "error",
      "prefer-rest-params": "error",
      "prefer-spread": "error",
      "no-restricted-imports": ["error", { paths: restrictedPaths, patterns: restrictedPatterns }],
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
    languageOptions: {
      globals: { self: "readonly" },
      parserOptions: { project: "./tsconfig.functions.json" },
    },
    rules: { "no-restricted-globals": ["error", notInDeno] },
  },
  {
    files: ["scripts/**", "drizzle/**", "*"],
    languageOptions: { parserOptions: { project: "./tsconfig.node.json" } },
  },
  {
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
    // `src` is one project with both browser and Node types, because it holds the server entry.
    files: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    ignores: [...SERVER_ENTRIES, ...TESTS],
    rules: {
      "no-restricted-globals": ["error", notInBrowsers],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...restrictedPaths,
            ...builtinModules.map((name) => ({ name, message: "A browser has no Node modules." })),
          ],
          patterns: [
            ...restrictedPatterns,
            { regex: "^node:", message: "A browser has no Node modules." },
            { regex: "^vitest(/|$)", message: "Only tests use Vitest." },
          ],
        },
      ],
      "no-restricted-syntax": ["error", ...typeEscapes, ...nodeImports],
    },
  },
  {
    files: SERVER_ENTRIES,
    rules: { "no-restricted-globals": ["error", notOnServer] },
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
  {
    files: ["**/*.d.{ts,mts,cts}", "**/*.d.*.ts"],
    rules: { "no-restricted-syntax": ["error", ...declarationFiles] },
  },
  eslintPluginPrettier,
  // eslint-config-prettier turns this off, but it catches bugs and code formatted by Prettier passes.
  { rules: { "no-unexpected-multiline": "error" } },
);
