import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": "off",
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",
    
    // React rules
    "react-hooks/exhaustive-deps": "off",
    "react-hooks/purity": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",
    
    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",
    
    // General JavaScript rules
    "no-restricted-syntax": [
      "error",
      {
        // Block every `(db as any)` cast — bypasses the typed Prisma client and
        // historically hid phantom delegates that crashed at runtime (TypeError/P2021).
        // If a model is missing from the client: npx prisma db pull && npx prisma generate.
        // Escape hatches need an inline eslint-disable with justification.
        "selector": "TSAsExpression[expression.name='db'][typeAnnotation.type='TSAnyKeyword']",
        "message": "Never use `(db as any)`. Use the typed delegate (db.<model>); if a model is missing, run `npx prisma db pull && npx prisma generate` first. See docs/db-audit-report.md (Category C).",
      },
    ],
    "@typescript-eslint/ban-ts-comment": [
      "error",
      {
        "ts-nocheck": true,
        "ts-ignore": "allow-with-description",
        "ts-expect-error": "allow-with-description",
      },
    ],
    "prefer-const": "off",
    "no-unused-vars": "off",
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "off",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "off",
    "no-useless-escape": "off",
  },
}, {
  plugins: { boundaries },
  settings: {
    "boundaries/elements": [
      { type: "shared", pattern: "src/shared/**/*" },
      { type: "core", pattern: "src/core/**/*" },
      { type: "module", pattern: "src/modules/*/**/*", capture: ["moduleName"] }
    ]
  },
  rules: {
    "boundaries/element-types": [
      2,
      {
        default: "allow",
        rules: [
          {
            from: ["shared"],
            disallow: ["module", "core"],
            message: "Shared components/hooks cannot import from business modules or core layer."
          },
          {
            from: ["module"],
            disallow: ["module"],
            message: "Modules cannot import directly from each other."
          }
        ]
      }
    ]
  }
}, {
  // Justified `(db as any)` uses — each documented in docs/db-audit-report.md (Category C):
  // - master-data/lookup: dynamic-dispatch over a validated model allowlist
  // - PrismaAuditExtension: dynamic model dispatch for the generic audit trail
  // - DocumentVersionService: legacy path; `document_version` table not yet materialized (M51)
  // NB: [table]/[id] must be escaped — ESLint globs treat [..] as a character class.
  files: [
    "src/app/api/master-data/lookup/\\[table\\]/route.ts",
    "src/core/audit/extensions/PrismaAuditExtension.ts",
    "src/modules/document-engine/application/DocumentVersionService.ts",
  ],
  rules: { "no-restricted-syntax": "off" },
}, {
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills"]
}];

export default eslintConfig;
