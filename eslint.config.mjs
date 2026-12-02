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
    
    // Design System: Raw palette class ban (Phase 7)
    // Only brand, success, warning, destructive, info, muted, border tokens allowed.
    // Design System: Text size floor (Phase 7)
    // Design System: Touch target height floor (Phase 7)
    "no-restricted-syntax": [
      "error",
      {
        "selector": "Literal[value=/^bg-(amber|emerald|rose|slate|orange|sky|teal|blue|indigo)-/]",
        "message": "Raw palette background class detected. Use semantic tokens: brand/success/warning/destructive/info/muted/border (with -soft/-foreground variants). See docs/ui-design-system.md.",
      },
      {
        "selector": "Literal[value=/^text-(amber|emerald|rose|slate|orange|sky|teal|blue|indigo)-/]",
        "message": "Raw palette text color class detected. Use semantic tokens: brand/success/warning/destructive/info/muted/border foreground variants. See docs/ui-design-system.md.",
      },
      {
        "selector": "Literal[value=/^border-(amber|emerald|rose|slate|orange|sky|teal|blue|indigo)-/]",
        "message": "Raw palette border color class detected. Use semantic tokens: brand/success/warning/destructive/info/muted/border. See docs/ui-design-system.md.",
      },
      {
        "selector": "Literal[value=/^text-\\[9px\\]$/]",
        "message": "text-[9px] below 12px typography floor. Use text-xs (12px minimum).",
      },
      {
        "selector": "Literal[value=/^text-\\[10px\\]$/]",
        "message": "text-[10px] below 12px typography floor. Use text-xs (12px minimum).",
      },
      {
        "selector": "Literal[value=/^text-\\[11px\\]$/]",
        "message": "text-[11px] below 12px typography floor. Use text-xs (12px minimum).",
      },
      {
        // Design System: Touch target height floor — h-7/h-8 below 44px (h-9 minimum)
        "selector": "Literal[value=/^h-7$/]",
        "message": "h-7 below 44px touch target floor. Use h-9 minimum for interactive elements.",
      },
      {
        "selector": "Literal[value=/^h-8$/]",
        "message": "h-8 below 44px touch target floor. Use h-9 minimum for interactive elements.",
      },
      {
        // Block every `(db as any)` cast — bypasses the typed Prisma client and
        // historically hid phantom delegates that crashed at runtime (TypeError/P2021).
        // If a model is missing from the client: npx prisma db pull && npx prisma generate.
        // Escape hatches need an inline eslint-disable with justification.
        "selector": "TSAsExpression[expression.name='db'][typeAnnotation.type='TSAnyKeyword']",
        "message": "Never use `(db as any)`. Use the typed delegate (db.<model>); if a model is missing, run `npx prisma db pull && npx prisma generate` first. See docs/db-audit-report.md (Category C).",
      },
      {
        // CR2 / DEC-7: all `*_ts` BigInt columns store epoch SECONDS (DB default
        // date_part('epoch', now())). BigInt(Date.now()) writes MILLISECONDS —
        // a 1000x timestamp corruption. Use nowEpoch() from '@/shared/utils/epoch'.
        "selector": "CallExpression[callee.name='BigInt'] CallExpression[callee.object.name='Date'][callee.property.name='now']",
        "message": "BigInt(Date.now()) writes epoch MILLISECONDS into *_ts columns that store epoch SECONDS (1000x corruption). Use nowEpoch() from '@/shared/utils/epoch'. See .agents/rules/database.md (CR2 / DEC-7).",
      },
      // DEC-41 / DEC-60 (M107): Prevent inline mixed-case workflow stage string literals.
      // Always import from WORKFLOW_STAGE in src/core/config/workflow-stages.ts
      // and compare DB-read UPPER_SNAKE_CASE values directly (runtime translation helpers are forbidden).
      {
        "selector": "Identifier[name='dbValueToWorkflowStage']",
        "message": "dbValueToWorkflowStage was removed in M107. DB stores canonical UPPER_SNAKE_CASE directly; use direct equality against WORKFLOW_STAGE.* / WORKFLOW_STATES.*. See .agents/rules/workflow-state-naming.md.",
      },
      {
        "selector": "Identifier[name='workflowStageToDbValue']",
        "message": "workflowStageToDbValue was removed in M107. DB stores canonical UPPER_SNAKE_CASE directly; use WORKFLOW_STAGE.* / WORKFLOW_STATES.*. See .agents/rules/workflow-state-naming.md.",
      },
      {
        "selector": "Identifier[name='DB_VALUE_TO_STAGE']",
        "message": "DB_VALUE_TO_STAGE was removed in M107. Compare DB UPPER_SNAKE_CASE values directly. See .agents/rules/workflow-state-naming.md.",
      },
      {
        "selector": "Identifier[name='STAGE_TO_DB_VALUE']",
        "message": "STAGE_TO_DB_VALUE was removed in M107. Use canonical UPPER_SNAKE_CASE WORKFLOW_STAGE.* constants directly. See .agents/rules/workflow-state-naming.md.",
      },
      {
        "selector": "Literal[value='Drafting']",
        "message": "Inline workflow stage 'Drafting' detected. Use WORKFLOW_STAGE.DRAFTING from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Draft']",
        "message": "Inline workflow stage 'Draft' detected. Use WORKFLOW_STAGE.DRAFT from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Rejected']",
        "message": "Inline workflow stage 'Rejected' detected. Use WORKFLOW_STAGE.REJECTED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Cancelled']",
        "message": "Inline workflow stage 'Cancelled' detected. Use WORKFLOW_STAGE.CANCELLED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Published']",
        "message": "Inline workflow stage 'Published' detected. Use WORKFLOW_STAGE.PUBLISHED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Approved']",
        "message": "Inline workflow stage 'Approved' detected. Use WORKFLOW_STAGE.APPROVED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='RnRAwardApproved']",
        "message": "Inline workflow stage 'RnRAwardApproved' detected. Use WORKFLOW_STAGE.RNR_AWARD_APPROVED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='CrossCollieryVerification']",
        "message": "Inline workflow stage 'CrossCollieryVerification' detected. Use WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='UnitSubmitted']",
        "message": "Inline workflow stage 'UnitSubmitted' detected. Use WORKFLOW_STAGE.UNIT_SUBMITTED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='AreaVetting']",
        "message": "Inline workflow stage 'AreaVetting' detected. Use WORKFLOW_STAGE.AREA_VETTING from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='HqVetting']",
        "message": "Inline workflow stage 'HqVetting' detected. Use WORKFLOW_STAGE.HQ_VETTING from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='AdministrativeApproval']",
        "message": "Inline workflow stage 'AdministrativeApproval' detected. Use WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Preparation']",
        "message": "Inline workflow stage 'Preparation' detected. Use WORKFLOW_STAGE.PREPARATION from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Initiation']",
        "message": "Inline workflow stage 'Initiation' detected. Use WORKFLOW_STAGE.INITIATION from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='Submitted']",
        "message": "Inline workflow stage 'Submitted' detected. Use WORKFLOW_STAGE.SUBMITTED from '@/core/config/workflow-stages' instead.",
      },
      // DEC-41: Prevent uppercase inline workflow stage string literals (SSOT uses UPPER_CASE only)
      {
        "selector": "Literal[value='DRAFTING']",
        "message": "Inline workflow stage 'DRAFTING' detected. Use WORKFLOW_STAGE.DRAFTING from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='APPROVED']",
        "message": "Inline workflow stage 'APPROVED' detected. Use WORKFLOW_STAGE.APPROVED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='COMPLETED']",
        "message": "Inline workflow stage 'COMPLETED' detected. Use WORKFLOW_STAGE.COMPLETED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='SATISFIED']",
        "message": "Inline workflow stage 'SATISFIED' detected. Use WORKFLOW_STAGE.SATISFIED from '@/core/config/workflow-stages' instead.",
      },
      {
        "selector": "Literal[value='VERIFIED']",
        "message": "Inline workflow stage 'VERIFIED' detected. Use WORKFLOW_STAGE.VERIFIED from '@/core/config/workflow-stages' instead.",
      },
      // DEC-41: Prevent substring matching on state strings (.includes()) — always use Set.has() or direct equality.
      {
        "selector": "CallExpression[callee.property.name='includes'][arguments.0.type='Literal'][callee.object.name=/([Ss]tate|[Ss]tatus|_state|_status)$/]",
        "message": "Substring matching (.includes()) on state strings detected. Use Set.has() or direct equality with WORKFLOW_STAGE.* constants instead. See src/core/config/workflow-stages.ts rule #3.",
      },
      {
        "selector": "CallExpression[callee.property.name='includes'][arguments.0.type='Literal'][callee.object.property.name=/([Ss]tate|[Ss]tatus|_state|_status)$/]",
        "message": "Substring matching (.includes()) on state strings detected. Use Set.has() or direct equality with WORKFLOW_STAGE.* constants instead. See src/core/config/workflow-stages.ts rule #3.",
      },
      {
        "selector": "CallExpression[callee.property.name='includes'][arguments.0.type='Literal'][callee.object.callee.name='String'][callee.object.arguments.0.name=/([Ss]tate|[Ss]tatus|_state|_status)$/]",
        "message": "Substring matching (.includes()) on state strings detected. Use Set.has() or direct equality with WORKFLOW_STAGE.* constants instead. See src/core/config/workflow-stages.ts rule #3.",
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
      // App-level view compositions live under shared/ for path-alias convenience,
      // but they orchestrate modules + core by design (Clean Architecture: views
      // are the composition root of each screen). Declared FIRST with stopMatching:
      // true and a bare ** (no /* suffix): the matcher resolves elements level by
      // level from the root, so "src/shared/**/*" would otherwise claim these files
      // at the "src/shared/components" level before "views" is ever reached.
      { type: "view", pattern: "src/shared/components/coalrr/views/**", stopMatching: true },
      // Layout shells are the app chrome (nav, topbar): they wire auth guards
      // and module navigation by design, same composition-root role as views.
      { type: "layout", pattern: "src/shared/components/layout/**", stopMatching: true },
      { type: "shared", pattern: "src/shared/**/*" },
      { type: "core", pattern: "src/core/**/*" },
      { type: "module", pattern: "src/modules/*", capture: ["moduleName"], stopMatching: true }
    ],
    "boundaries/files": [
      {
        category: "module-composition-view",
        pattern: "src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx"
      }
    ]
  },
  rules: {
    "boundaries/dependencies": [
      2,
      {
        default: "allow",
        checkInternals: true,
        policies: [
          {
            from: { element: { type: "shared" } },
            disallow: { to: { element: { type: ["module", "core"] } } },
            message: "Shared components/hooks cannot import from business modules or core layer."
          },
          {
            // Views are the composition root of each screen: they orchestrate
            // modules (M1-M10 components) and core providers by design.
            from: { element: { type: "view" } },
            allow: { to: { element: { type: ["shared", "core", "module", "view"] } } },
            message: "Views may compose shared, core and module elements only."
          },
          {
            // Layout shells compose the app chrome: auth guards + navigation.
            from: { element: { type: "layout" } },
            allow: { to: { element: { type: ["shared", "core", "module", "layout"] } } },
            message: "Layout shells may compose shared, core and module elements only."
          },
          {
            from: { element: { type: "module" } },
            disallow: { to: { element: { type: "module" } } },
            message: "Modules cannot import directly from each other."
          },
          {
            from: { element: { type: "module" } },
            allow: { dependency: { relationship: { to: "internal" } } },
            message: "Modules may use their own internal elements."
          },
          {
            from: { file: { categories: "module-composition-view" } },
            allow: { to: { element: { type: "module" } } },
            message: "Screen composition may combine module components."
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
    "src/app/api/master-data/lookup/[table]/route.ts",
    "src/core/audit/extensions/PrismaAuditExtension.ts",
    "src/modules/document-engine/application/DocumentVersionService.ts",
    "src/app/api/claims/nomination-form-a/route.ts",
  ],
  rules: { "no-restricted-syntax": "off" },
}, {
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills", "src/lib/generated/**", ".kilo/**", ".kilocode/**", ".agents/**", ".gsd/**", ".freebuff/**", "uploads/**", "scratch/**"]
}];

export default eslintConfig;
