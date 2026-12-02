import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Next.js 16 flat config (React, React Hooks, jsx-a11y, import, TypeScript rules) plus project choices.
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Evidence images come from blob: URLs (frames extracted in the browser) and the media API with
      // Range support; next/image cannot optimize either. Images use loading="lazy" instead.
      "@next/next/no-img-element": "off",
      // A leading underscore marks a value that is intentionally unused (for example when omitting
      // fields by destructuring).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Playwright fixtures receive a `use` callback; it is not the React `use` hook.
    files: ["tests/e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // CommonJS preload scripts for the Node test runner.
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    ".test-dist/**",
    "node_modules/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
  ]),
]);
