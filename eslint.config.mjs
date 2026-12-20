import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const domainRestrictions = [
  {
    group: [
      "@/application",
      "@/application/*",
      "@/adapters",
      "@/adapters/*",
      "@/infrastructure",
      "@/infrastructure/*",
      "@/app/*",
    ],
    message:
      "Hexagonal boundary: domain must not import application, adapters, infrastructure, or app.",
  },
  {
    group: ["next", "next/*", "react", "react-dom", "react/*", "react-dom/*"],
    message:
      "Hexagonal boundary: domain must be framework-free (no Next.js/React).",
  },
];

const applicationRestrictions = [
  {
    group: [
      "@/adapters",
      "@/adapters/*",
      "@/infrastructure",
      "@/infrastructure/*",
      "@/app/*",
    ],
    message:
      "Hexagonal boundary: application may depend only on domain/application (ports + use cases). No adapters, infrastructure, or app.",
  },
  {
    group: ["next", "next/*", "react", "react-dom", "react/*", "react-dom/*"],
    message:
      "Hexagonal boundary: application must be framework-free (no Next.js/React).",
  },
];

const adaptersRestrictions = [
  {
    group: ["@/app/*", "@/infrastructure", "@/infrastructure/*"],
    message:
      "Hexagonal boundary: adapters must not import driving app or infrastructure composition. Depend on application ports/domain only.",
  },
  {
    group: ["next", "next/*", "react", "react-dom", "react/*", "react-dom/*"],
    message:
      "Hexagonal boundary: adapters must be framework-free (no Next.js/React).",
  },
];

const appRestrictions = [
  {
    group: [
      "@/adapters",
      "@/adapters/*",
      "@/domain/rules",
      "@/domain/rules/*",
    ],
    message:
      "Hexagonal boundary: driving app (UI/API routes) must not import adapters or domain rules directly. Use application use cases (wired via composition root).",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Hexagonal architecture boundary enforcement (F0.3).
  // Layers: domain <- application <- adapters/app; infrastructure is the composition root.
  {
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: domainRestrictions }],
    },
  },
  {
    files: ["src/application/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: applicationRestrictions }],
    },
  },
  {
    files: ["src/adapters/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: adaptersRestrictions }],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: appRestrictions }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
