/**
 * Single Source of Truth (SSoT) for Citizen Portal Capabilities and Permissions.
 *
 * Governs the permissions granted to verified citizen user sessions and the
 * statutory 'Citizen' role seeded in the database.
 * Strictly adheres to .agents/rules/config-management.md & security.md (zero drift).
 */

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY-CRITICAL: This is the strict allowlist for citizen session capabilities.
// Citizens may ONLY hold the specific permissions enumerated here.
// NEVER add wildcard entries (e.g. 'document.*', 'claim.*') — they would permit
// privilege escalation to admin-only actions such as:
//   claim.approve, claim.certify, claim.withdraw.other,
//   document.admin, document.sign, document.delete
// Each entry must be a fully-qualified, non-wildcard permission string.
// ─────────────────────────────────────────────────────────────────────────────
export const CITIZEN_CAPABILITIES = [
  // ── Project & General ──────────────────────────────────────────────────
  'project.view',

  // ── Claim Lifecycle (M3) — citizens may only view, submit, or withdraw their OWN claims ──
  'claim.view',
  'claim.create',
  'claim.submit',
  'claim.edit',
  'claim.withdraw',

  // ── Document Access (M11) — only own-document download, NO admin/sign/delete ───────────
  'document.view',
  'document.generate',
  'document.save',
  'document.download.own',

  // ── Grievance (M3-G) ──────────────────────────────────────────────────
  'grievance.submit',
  'grievance.view',
  'grievance.withdraw',

  // ── Nominee Pooling (M9) ───────────────────────────────────────────────
  'pool.view.own',
  'citizen.formA.submit',
  'citizen.pool.view.own',

  // ── Employment Verification (M10) ──────────────────────────────────────
  'employment.view',
  'employment.apply',
  'employment.form_v.submit',

  // ── Payment / Compensation Tracking (M4) — view only ──────────────────
  'disbursement.view',
] as const

export type CitizenCapability = (typeof CITIZEN_CAPABILITIES)[number]
