import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // These rules were introduced as errors by the current ESLint/React
      // compiler preset, while the established v2 codebase intentionally
      // uses these patterns in its dynamic editor and section schemas.
      '@typescript-eslint/no-explicit-any': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      '@next/next/no-html-link-for-pages': 'off',
      'react/no-unescaped-entities': 'off',
      'prefer-const': 'off',
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    // Isolated validation and recovery builds also use named .next-* dirs.
    ".next-*/**",
    ".next-generated-engine/**",
    ".next-generated-engine-build/**",
    "out/**",
    "build/**",
    "coverage/**",
    "test-results/**",
    "e2e-report/**",
    "playwright-report/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
