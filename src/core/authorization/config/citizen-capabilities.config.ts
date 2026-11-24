/**
 * Single Source of Truth (SSoT) for Citizen Portal Capabilities and Permissions.
 *
 * Governs the permissions granted to verified citizen user sessions and the
 * statutory 'Citizen' role seeded in the database.
 * Strictly adheres to .agents/rules/config-management.md & security.md (zero drift).
 */

export const CITIZEN_CAPABILITIES = [
  // ── Project & General ──────────────────────────────────────────────────
  'project.view',

  // ── Claim Lifecycle (M3) ───────────────────────────────────────────────
  'claim.view',
  'claim.create',
  'claim.submit',
  'claim.edit',

  // ── Document Access & Generation (M11) ─────────────────────────────────
  'document.*',
  'document.view',
  'document.generate',
  'document.save',

  // ── Nominee Pooling (M9) ───────────────────────────────────────────────
  'pool.view.own',
  'citizen.formA.submit',
  'citizen.pool.view.own',

  // ── Employment Verification (M10) ──────────────────────────────────────
  'employment.view',
  'employment.apply',
  'employment.form_v.submit',

  // ── Payment / Compensation Tracking (M4) ───────────────────────────────
  'disbursement.view',
] as const

export type CitizenCapability = (typeof CITIZEN_CAPABILITIES)[number]
