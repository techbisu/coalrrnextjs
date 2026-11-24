import 'dotenv/config'
import type { PrismaClient } from '@/lib/generated/prisma/client'
import { createRawPrismaClient } from '@/lib/prisma-client'
import { randomUUID } from 'crypto'
import { WILDCARD_PERMISSION, TIER_PERMISSION_CODES, TIER_CLOSURE, ROLE_NAMES } from '@/core/config/rbac.config'
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config'

/**
 * Hierarchy tier closure per canonical seeded role (role.name = identity key).
 * Tiers are PERMISSIONS (tier.*) granted as a transitive closure:
 * unit ⊂ area ⊂ hq ⊂ board. Legacy aliases map to their composite tier.
 * Exported for the RBAC invariant tests (tests/unit/core/authorization).
 */
export const ROLE_TIER_GRANTS: Record<string, keyof typeof TIER_PERMISSION_CODES> = {
  // Unit tier
  'Land Clerk': 'UNIT',
  'Surveyor': 'UNIT',
  'Colliery Manager': 'UNIT',
  'Project Agent': 'UNIT',
  'Unit Officer': 'UNIT',
  'Deo': 'UNIT',
  // Area tier (includes unit)
  'Area Land Officer': 'AREA',
  'Area Land Cell Member': 'AREA',
  'Area General Manager': 'AREA',
  'Area Finance Manager': 'AREA',
  'Area Officer': 'AREA',
  // HQ tier (includes area + unit)
  'Land Officer LRE': 'HQ',
  'GM LRE': 'HQ',
  'GM Planning': 'HQ',
  'GM Finance': 'HQ',
  'GM Safety': 'HQ',
  // Board tier (includes hq + area + unit)
  'Director': 'BOARD',
  'Super Administrator': 'BOARD',
}

export const CANONICAL_PERMS = [
  // ── Hierarchy tier permissions (granted as closure per role) ────────────
  // NOTE: the wildcard privilege is NOT in this shared array — Director
  // spreads `perms` and must stay NOT privileged (A1 disposition). '*' is
  // appended to Super Administrator's definition only.
  TIER_PERMISSION_CODES.UNIT,
  TIER_PERMISSION_CODES.AREA,
  TIER_PERMISSION_CODES.HQ,
  TIER_PERMISSION_CODES.BOARD,

  // ── Project module ──────────────────────────────────────────────────────
  'project.view', 'project.create', 'project.edit', 'project.lock',
  'project.file.workspace.view',    // view & download files on project entities
  'project.file.workspace.upload',  // upload / link / tag files on project entities

  // ── Land Acquisition module ─────────────────────────────────────────────
  'acquisition.view', 'acquisition.create', 'acquisition.edit', 'acquisition.approve',
  'acquisition.file.workspace.view',
  'acquisition.file.workspace.upload',

  // ── Proposal module ─────────────────────────────────────────────────────
  'proposal.view', 'proposal.create', 'proposal.edit', 'proposal.approve',
  'proposal.file.workspace.view',
  'proposal.file.workspace.upload',

  // ── Payroll / Compensation module ───────────────────────────────────────
  'payroll.view', 'payroll.create', 'payroll.edit', 'payroll.approve', 'payroll.reject',
  'payroll.sign_antidup', 'payroll.area_vet', 'payroll.hq_vet', 'payroll.award.publish',
  'payroll.valuation.request', 'payroll.valuation.verify',
  'payroll.file.workspace.view',
  'payroll.file.workspace.upload',

  // ── Global File Manager module ──────────────────────────────────────────
  'file.workspace.view',    // global view & download files on any entity
  'file.workspace.upload',  // global upload / link / tag files on any entity

  // ── PAF Census (M6) module ──────────────────────────────────────────────
  'paf.view', 'paf.create', 'paf.edit', 'paf.delete', 'paf.census', 'paf.verify', 'paf.lock',
  'paf.file.workspace.view', 'paf.file.workspace.upload', 'paf.file.workspace.unlink',

  // ── R&R Asset Proposal (M7) module ──────────────────────────────────────
  'rnr.view', 'rnr.create', 'rnr.assemble', 'rnr.area_vet', 'rnr.hq_vet', 'rnr.award.publish',

  // ── Cross-Module Workflow ────────────────────────────────────────────────
  'workflow.view', 'workflow.approve', 'workflow.reject', 'workflow.return',

  // ── Nominee Pool (M9) module ──────────────────────────────────────────
  'pool.view', 'pool.view.own', 'pool.create', 'pool.contribute',
  'pool.nominate.internal', 'pool.revoke_contribution',
  'pool.file.workspace.view', 'pool.file.workspace.upload',
  'citizen.formA.submit', 'citizen.pool.view.own',

  // ── Employment Verification (M10) module ────────────────────────────────
  'employment.view', 'employment.apply', 'employment.form_v.submit',
  'employment.unit_verify', 'employment.area_verify', 'employment.hq_screen',
  'employment.publish', 'employment.appoint', 'employment.reject', 'employment.approve',
  'employment.pool.view', 'employment.pool.create', 'employment.serial.view',
  'employment.file.workspace.view', 'employment.file.workspace.upload',

  // ── Document Signature Permissions (Statutory Form Signatures — ECL Internal Only) ─────
  'form_xvi.sign.surveyor',
  'form_xvi.sign.manager',
  'form_xvi.sign.agent',

  'form_vii.sign.purchasing_land_clerk',
  'form_vii.sign.purchasing_survey_officer',
  'form_vii.sign.purchasing_project_manager',
  'form_vii.sign.purchasing_project_agent',
  'form_vii.sign.purchasing_area_land_officer',
  'form_vii.sign.purchasing_area_gm',

  'form_vii.sign.adjacent_land_clerk',
  'form_vii.sign.adjacent_survey_officer',
  'form_vii.sign.adjacent_project_manager',
  'form_vii.sign.adjacent_project_agent',
  'form_vii.sign.adjacent_area_land_officer',
  'form_vii.sign.adjacent_area_gm',

  'form_xxii.sign.area_land_cell_member',
  'form_xxii.sign.area_land_officer',
  'form_xxii.sign.area_gm',

  // Form-I
  'form_i.sign.land_clerk',
  'form_i.sign.surveyor',
  'form_i.sign.colliery_manager',

  // Form-II
  'form_ii.sign.land_clerk',
  'form_ii.sign.surveyor',
  'form_ii.sign.colliery_manager',
  'form_ii.sign.project_agent',

  // Form-III
  'form_iii.sign.area_land_officer',
  'form_iii.sign.area_gm',

  // Form-IV
  'form_iv.sign.surveyor',
  'form_iv.sign.colliery_manager',
  'form_iv.sign.area_land_officer',

  // Form-IV Possession
  'form_iv_possession.sign.colliery_manager',
  'form_iv_possession.sign.project_agent',
  'form_iv_possession.sign.area_land_officer',
  'form_iv_possession.sign.area_gm',

  // Form-V (ECL internal signatures only)
  'form_v.sign.land_clerk',
  'form_v.sign.colliery_manager',
  'form_v.sign.area_land_officer',

  // Form-VI
  'form_vi.sign.land_clerk',
  'form_vi.sign.surveyor',
  'form_vi.sign.colliery_manager',

  // Form-VIII
  'form_viii.sign.land_clerk',
  'form_viii.sign.surveyor',
  'form_viii.sign.colliery_manager',
  'form_viii.sign.project_agent',
  'form_viii.sign.area_land_officer',
  'form_viii.sign.area_gm',

  // Form-IX
  'form_ix.sign.land_clerk',
  'form_ix.sign.colliery_manager',
  'form_ix.sign.project_agent',
  'form_ix.sign.area_land_officer',
  'form_ix.sign.area_gm',

  // Form-X
  'form_x.sign.land_clerk',
  'form_x.sign.surveyor',
  'form_x.sign.colliery_manager',
  'form_x.sign.project_agent',
  'form_x.sign.area_land_officer',
  'form_x.sign.area_personnel_manager',

  // Form-XI
  'form_xi.sign.surveyor',
  'form_xi.sign.colliery_manager',
  'form_xi.sign.project_agent',
  'form_xi.sign.area_land_officer',

  // Form-XII
  'form_xii.sign.land_clerk',
  'form_xii.sign.colliery_manager',
  'form_xii.sign.project_agent',
  'form_xii.sign.area_land_officer',
  'form_xii.sign.area_personnel_manager',

  // Form-XIII
  'form_xiii.sign.area_land_cell_member',
  'form_xiii.sign.area_land_officer',
  'form_xiii.sign.area_gm',

  // Form-XIV
  'form_xiv.sign.land_officer_hq',
  'form_xiv.sign.gm_lre_hq',

  // Form-XV
  'form_xv.sign.surveyor',
  'form_xv.sign.colliery_manager',
  'form_xv.sign.area_land_officer',

  // Form-XVA
  'form_xva.sign.surveyor',
  'form_xva.sign.colliery_manager',
  'form_xva.sign.area_land_officer',

  // Form-XVII
  'form_xvii.sign.land_clerk',
  'form_xvii.sign.surveyor',
  'form_xvii.sign.colliery_manager',
  'form_xvii.sign.project_agent',
  'form_xvii.sign.area_land_officer',
  'form_xvii.sign.area_personnel_manager',

  // Form-XVIII
  'form_xviii.sign.land_clerk',
  'form_xviii.sign.colliery_manager',
  'form_xviii.sign.project_agent',
  'form_xviii.sign.area_land_officer',
  'form_xviii.sign.area_personnel_manager',

  // Form-XIX
  'form_xix.sign.colliery_manager',
  'form_xix.sign.area_land_officer',

  // Form-XXI
  'form_xxi.sign.area_land_officer',
  'form_xxi.sign.area_gm',

  // Form-XXIII
  'form_xxiii.sign.area_land_officer',
  'form_xxiii.sign.area_gm',

  // Form-XXIV
  'form_xxiv.sign.area_gm',

  // Form-A (ECL internal signatures only)
  'form_a.sign.land_clerk',
  'form_a.sign.surveyor',
  'form_a.sign.colliery_manager',

  // Form-B
  'form_b.sign.surveyor',
  'form_b.sign.colliery_manager',
  'form_b.sign.project_agent',

  // Form-C
  'form_c.sign.unit_officer',
  'form_c.sign.area_personnel_manager',

  // Form-D
  'form_d.sign.surveyor',
  'form_d.sign.colliery_manager',
  'form_d.sign.project_agent',
  'form_d.sign.area_land_officer',
  'form_d.sign.area_finance_manager',

  // Attestation Form (ECL authorities only)
  'attestation_form.sign.area_land_officer',
  'attestation_form.sign.area_gm',

  // ── Disbursement & Form-D Permanent Ledger module (M8) ───────────────────
  'disbursement.view', 'disbursement.create', 'disbursement.approve_finance', 'disbursement.execute',
  'disbursement.reconcile', 'disbursement.annuity.manage', 'disbursement.tribunal.record',
  'disbursement.decrypt_bank', 'ledger.view', 'ledger.export',

  // ── Admin module ────────────────────────────────────────────────────────
  'admin.users.view', 'admin.users.manage',
  'admin.roles.view', 'admin.roles.manage',
  'admin.permissions.view', 'admin.permissions.manage',
] as const

export const HOTFIX_PERMS = [
  'role.manage',
  'disbursement.approve',
  'file.workspace.unlink',
  'project.file.workspace.unlink',
  'acquisition.file.workspace.unlink',
  'proposal.file.workspace.unlink',
  'payroll.file.workspace.unlink',
  'document.review',
  'document.edit',
  'proposal.sign',
  'milestone.view',
  'audit.view',
  'claim.create',
  'claim.edit',
  'claim.view',
  'claim.submit',
  'claim.verify',
  'dashboard.view',
  'document.*',
  'document.sign',
  'document.save',
  'document.view',
  'document.generate',
  'mobile.sync.submit',
  'permission.manage',
  'possession.dispatch',
  'possession.sign_manager',
  'possession.view',
  'project.delete',
  'proposal.addplot',
  'user.view',
  'workflow.approve',
  'workflow.view',
  'workflow.edit',
  'rnr.edit',
  // Workflow Inbox (task completion + inbox views)
  'workflow.manage',
  'workflow.view_all',
  'claim.approve',
  'compensation.view',
  'compensation.edit',
  'compensation.approve',
  'land_schedule.view',
  'land_schedule.edit',
  'document.download_docx',
  'claim.certify',
  'claim.legal_scrutiny',
  'user.manage',
  'edx.record',
  'proposal.reassign',
  // Permissions enforced by current API routes and workflow guards.
  'claim.publish_form_iii',
  'claim.sign_form_ii',
  'claim.trigger_m3',
  'disbursement.export',
  'disbursement.release',
  'disbursement.settle',
  'employment.failed_to_create_pool',
  'employment.failed_to_load_pool_detail',
  'employment.failed_to_load_pools',
  'employment.failed_to_verify_pool',
  'employment.nominate',
  'employment.pool_not_found',
  'employment.verify',
  'payroll.award',
  'payroll.publish',
  'possession.admin',
  'possession.edit',
  'proposal.forward',
  'proposal.return',
  'workflow.transition',
] as const

export const SEEDED_PERMISSIONS = [...CANONICAL_PERMS, ...HOTFIX_PERMS] as const

// 1. Core operational permissions bundles
export const adminPerms = [
    'role.manage',
    'file.workspace.unlink',
    'project.file.workspace.unlink',
    'acquisition.file.workspace.unlink',
    'proposal.file.workspace.unlink',
    'payroll.file.workspace.unlink',
    'disbursement.approve',
    'document.download_docx',
  ]

  export const baseViewPerms = [
    'project.view', 'project.file.workspace.view',
    'acquisition.view', 'acquisition.file.workspace.view',
    'proposal.view', 'proposal.file.workspace.view',
    'payroll.view', 'payroll.file.workspace.view',
    'paf.view', 'paf.file.workspace.view',
    'rnr.view',
    'pool.view', 'pool.file.workspace.view',
    'employment.view', 'employment.file.workspace.view',
    'file.workspace.view',
    'milestone.view',
    'dashboard.view',
    'workflow.view',
  ]

  export const unitOperatorPerms = [
    'project.view', 'project.create', 'project.edit',
    'project.file.workspace.view', 'project.file.workspace.upload',
    'acquisition.view', 'acquisition.create', 'acquisition.edit',
    'acquisition.file.workspace.view', 'acquisition.file.workspace.upload',
    'proposal.view', 'proposal.create', 'proposal.edit',
    'proposal.file.workspace.view', 'proposal.file.workspace.upload',
    'payroll.view', 'payroll.create', 'payroll.edit', 'payroll.sign_antidup', 'payroll.valuation.request',
    'payroll.file.workspace.view', 'payroll.file.workspace.upload',
    'paf.view', 'paf.create', 'paf.edit', 'paf.census',
    'paf.file.workspace.view', 'paf.file.workspace.upload',
    'rnr.view', 'rnr.create', 'rnr.assemble',
    'pool.view', 'pool.create', 'pool.contribute', 'pool.revoke_contribution',
    'pool.file.workspace.view', 'pool.file.workspace.upload',
    'employment.view', 'employment.apply', 'employment.form_v.submit', 'employment.unit_verify',
    'employment.pool.view', 'employment.pool.create',
    'employment.file.workspace.view', 'employment.file.workspace.upload',
    'file.workspace.view', 'file.workspace.upload',
    'document.edit',
    'milestone.view',
    'land_schedule.view', 'land_schedule.edit',
    'compensation.view', 'compensation.edit',
    'document.download_docx',
    'dashboard.view',
    'workflow.view',
  ]

  export const areaReviewerPerms = [
    'project.view', 'project.edit', 'project.lock',
    'project.file.workspace.view', 'project.file.workspace.upload',
    'acquisition.view', 'acquisition.edit', 'acquisition.approve',
    'acquisition.file.workspace.view', 'acquisition.file.workspace.upload',
    'proposal.view', 'proposal.edit', 'proposal.approve',
    'proposal.file.workspace.view', 'proposal.file.workspace.upload',
    'payroll.view', 'payroll.approve', 'payroll.area_vet', 'payroll.valuation.verify',
    'payroll.file.workspace.view', 'payroll.file.workspace.upload',
    'paf.view', 'paf.verify',
    'paf.file.workspace.view', 'paf.file.workspace.upload',
    'rnr.view', 'rnr.area_vet',
    'pool.view', 'pool.nominate.internal', 'pool.file.workspace.view',
    'employment.view', 'employment.area_verify', 'employment.pool.view',
    'employment.file.workspace.view', 'employment.file.workspace.upload',
    'file.workspace.view', 'file.workspace.upload',
    'document.review',
    'document.edit',
    'proposal.sign',
    'milestone.view',
    'land_schedule.view', 'land_schedule.edit',
    'compensation.view', 'compensation.edit', 'compensation.approve',
    'claim.approve',
    'document.download_docx',
    'dashboard.view',
    'workflow.view',
  ]

  export const hqApproverPerms = [
    'project.view', 'project.edit', 'project.lock',
    'project.file.workspace.view', 'project.file.workspace.upload',
    'acquisition.view', 'acquisition.edit', 'acquisition.approve',
    'acquisition.file.workspace.view', 'acquisition.file.workspace.upload',
    'proposal.view', 'proposal.edit', 'proposal.approve',
    'proposal.file.workspace.view', 'proposal.file.workspace.upload',
    'payroll.view', 'payroll.create', 'payroll.approve', 'payroll.reject', 'payroll.hq_vet', 'payroll.award.publish',
    'payroll.file.workspace.view', 'payroll.file.workspace.upload',
    'paf.view', 'paf.lock',
    'paf.file.workspace.view', 'paf.file.workspace.upload',
    'rnr.view', 'rnr.create', 'rnr.hq_vet', 'rnr.award.publish',
    'disbursement.view', 'disbursement.approve_finance', 'disbursement.reconcile',
    'ledger.view', 'ledger.export',
    'employment.view', 'employment.hq_screen', 'employment.publish', 'employment.appoint',
    'employment.reject', 'employment.approve', 'employment.serial.view',
    'employment.file.workspace.view', 'employment.file.workspace.upload',
    'file.workspace.view', 'file.workspace.upload',
    'document.review',
    'document.edit',
    'proposal.sign',
    'milestone.view',
    'land_schedule.view', 'land_schedule.edit',
    'compensation.view', 'compensation.edit', 'compensation.approve',
    'claim.approve',
    'document.download_docx',
    'dashboard.view',
    'workflow.view',
  ]

  // 2. Role Definitions mapped directly to specifications
  export const roleDefinitions: Record<string, { displayName: string; description: string; permissions: string[] }> = {
    // ── Citizen Role ────────────────────────────────────────────────────────
    'Citizen': {
      displayName: 'Citizen / Landowner Nominee',
      description: 'Citizen claimant, landowner, or nominee submitting Form-A or viewing personal pool',
      permissions: [...CITIZEN_CAPABILITIES],
    },

    // ── 4 Unique Unit Roles ─────────────────────────────────────────────────
    'Land Clerk': {
      displayName: 'Land Clerk / Revenue Inspector',
      description: 'Prepares & reconciles land records, tenancy certificates, and Form-VII land schedules',
      permissions: [
        ...unitOperatorPerms,
        'form_vii.sign.purchasing_land_clerk',
        'form_vii.sign.adjacent_land_clerk',
        'form_i.sign.land_clerk',
        'form_ii.sign.land_clerk',
        'form_v.sign.land_clerk',
        'form_vi.sign.land_clerk',
        'form_viii.sign.land_clerk',
        'form_ix.sign.land_clerk',
        'form_x.sign.land_clerk',
        'form_xi.sign.surveyor',
        'form_xii.sign.land_clerk',
        'form_xvii.sign.land_clerk',
        'form_xviii.sign.land_clerk',
        'form_a.sign.land_clerk',
      ],
    },
    'Surveyor': {
      displayName: 'Unit Surveyor',
      description: 'Carries out physical land demarcation, boundary checks, Form-XVI & Form-VII survey certifications',
      permissions: [
        ...unitOperatorPerms,
        'form_xvi.sign.surveyor',
        'form_vii.sign.purchasing_survey_officer',
        'form_vii.sign.adjacent_survey_officer',
        'form_i.sign.surveyor',
        'form_ii.sign.surveyor',
        'form_iv.sign.surveyor',
        'form_vi.sign.surveyor',
        'form_viii.sign.surveyor',
        'form_x.sign.surveyor',
        'form_xi.sign.surveyor',
        'form_xv.sign.surveyor',
        'form_xva.sign.surveyor',
        'form_xvii.sign.surveyor',
        'form_a.sign.surveyor',
        'form_b.sign.surveyor',
        'form_d.sign.surveyor',
      ],
    },
    'Colliery Manager': {
      displayName: 'Colliery / Project Manager',
      description: 'Certifies five-point compliance on Form-XVI and Colliery Manager reconciliation on Form-VII',
      permissions: [
        ...unitOperatorPerms,
        'acquisition.approve', 'proposal.approve',
        'document.review', 'proposal.sign',
        'form_xvi.sign.manager',
        'form_vii.sign.purchasing_project_manager',
        'form_vii.sign.adjacent_project_manager',
        'form_i.sign.colliery_manager',
        'form_ii.sign.colliery_manager',
        'form_iv.sign.colliery_manager',
        'form_iv_possession.sign.colliery_manager',
        'form_v.sign.colliery_manager',
        'form_vi.sign.colliery_manager',
        'form_viii.sign.colliery_manager',
        'form_ix.sign.colliery_manager',
        'form_x.sign.colliery_manager',
        'form_xi.sign.colliery_manager',
        'form_xii.sign.colliery_manager',
        'form_xv.sign.colliery_manager',
        'form_xva.sign.colliery_manager',
        'form_xvii.sign.colliery_manager',
        'form_xviii.sign.colliery_manager',
        'form_xix.sign.colliery_manager',
        'form_a.sign.colliery_manager',
        'form_b.sign.colliery_manager',
        'form_d.sign.colliery_manager',
      ],
    },
    'Project Agent': {
      displayName: 'Project / Colliery Agent',
      description: 'Unit-level executive authority; endorses Form-XVI and Form-VII for transmission to Area',
      permissions: [
        ...unitOperatorPerms,
        'acquisition.approve', 'proposal.approve',
        'document.review', 'proposal.sign',
        'form_xvi.sign.agent',
        'form_vii.sign.purchasing_project_agent',
        'form_vii.sign.adjacent_project_agent',
        'form_ii.sign.project_agent',
        'form_iv_possession.sign.project_agent',
        'form_viii.sign.project_agent',
        'form_ix.sign.project_agent',
        'form_x.sign.project_agent',
        'form_xi.sign.project_agent',
        'form_xii.sign.project_agent',
        'form_xvii.sign.project_agent',
        'form_xviii.sign.project_agent',
        'form_b.sign.project_agent',
        'form_d.sign.project_agent',
      ],
    },

    // ── 3 Unique Area Roles ─────────────────────────────────────────────────
    'Area Land Officer': {
      displayName: 'Area Land Dealing Officer (ALDO)',
      description: 'Area land officer; conducts 13-year search vetting, Form-VII review, and Form-XXII title clearance',
      permissions: [
        ...areaReviewerPerms,
        'form_vii.sign.purchasing_area_land_officer',
        'form_vii.sign.adjacent_area_land_officer',
        'form_xxii.sign.area_land_officer',
        'form_iii.sign.area_land_officer',
        'form_iv.sign.area_land_officer',
        'form_iv_possession.sign.area_land_officer',
        'form_v.sign.area_land_officer',
        'form_viii.sign.area_land_officer',
        'form_ix.sign.area_land_officer',
        'form_x.sign.area_land_officer',
        'form_xi.sign.area_land_officer',
        'form_xii.sign.area_land_officer',
        'form_xiii.sign.area_land_officer',
        'form_xv.sign.area_land_officer',
        'form_xva.sign.area_land_officer',
        'form_xvii.sign.area_land_officer',
        'form_xviii.sign.area_land_officer',
        'form_xix.sign.area_land_officer',
        'form_xxi.sign.area_land_officer',
        'form_xxiii.sign.area_land_officer',
        'form_d.sign.area_land_officer',
        'attestation_form.sign.area_land_officer',
      ],
    },
    'Area Land Cell Member': {
      displayName: 'Area Land Cell Committee Member',
      description: 'Multi-disciplinary committee member for statutory, legal, and valuation clearance on Form-XXII',
      permissions: [
        ...baseViewPerms,
        'acquisition.approve', 'proposal.approve',
        'document.review',
        'form_xxii.sign.area_land_cell_member',
        'form_xiii.sign.area_land_cell_member',
      ],
    },
    'Area General Manager': {
      displayName: 'Area General Manager (AGM)',
      description: 'Head of Area Office; approves Form-VII cross-colliery reconciliation and Form-XXII area vetting',
      permissions: [
        ...areaReviewerPerms,
        'form_vii.sign.purchasing_area_gm',
        'form_vii.sign.adjacent_area_gm',
        'form_xxii.sign.area_gm',
        'form_iii.sign.area_gm',
        'form_iv_possession.sign.area_gm',
        'form_viii.sign.area_gm',
        'form_ix.sign.area_gm',
        'form_xiii.sign.area_gm',
        'form_xxi.sign.area_gm',
        'form_xxiii.sign.area_gm',
        'form_xxiv.sign.area_gm',
        'attestation_form.sign.area_gm',
      ],
    },
    'Area Finance Manager': {
      displayName: 'Area Finance Manager (AFM)',
      description: 'Area head of Finance; reviews and approves disbursement orders, reconciles RTGS scrolls, manages annuity schedules and ledger',
      permissions: [
        ...baseViewPerms,
        'payroll.view', 'payroll.approve',
        'disbursement.view', 'disbursement.create', 'disbursement.approve', 'disbursement.approve_finance', 'disbursement.execute',
        'disbursement.reconcile', 'disbursement.annuity.manage', 'disbursement.tribunal.record',
        'disbursement.decrypt_bank', 'ledger.view', 'ledger.export',
        'file.workspace.upload',
        'form_d.sign.area_finance_manager',
      ],
    },

    // ── 5 Unique HQ Roles ───────────────────────────────────────────────────
    'Land Officer LRE': {
      displayName: 'Land Officer (L&RE HQ)',
      description: 'HQ Land & Revenue executive; reviews acquisition proposals, compensation files, and gazette drafts',
      permissions: [
        ...hqApproverPerms,
        'form_xiv.sign.land_officer_hq',
      ],
    },
    'GM LRE': {
      displayName: 'General Manager (Land & Revenue HQ)',
      description: 'HQ head of Land & Revenue Estate; sanctions land proposals, Form-XXII vetting, and compensation awards',
      permissions: [
        ...hqApproverPerms,
        'form_xiv.sign.gm_lre_hq',
      ],
    },
    'GM Planning': {
      displayName: 'General Manager (Planning HQ)',
      description: 'HQ head of Project Planning; evaluates Conceptual Reports, PR Schemes, baseline limits, and GIS bounds',
      permissions: hqApproverPerms,
    },
    'GM Finance': {
      displayName: 'General Manager (Finance HQ)',
      description: 'HQ head of Finance; sanctions financial concurrence, acquisition budgets, and disbursement funds',
      permissions: [
        ...baseViewPerms,
        'payroll.create', 'payroll.approve',
        'compensation.approve',
        'acquisition.approve', 'proposal.approve',
        'disbursement.view', 'disbursement.create', 'disbursement.approve', 'disbursement.approve_finance', 'disbursement.execute',
        'disbursement.reconcile', 'disbursement.annuity.manage', 'disbursement.tribunal.record',
        'disbursement.decrypt_bank', 'ledger.view', 'ledger.export',
        'document.review', 'proposal.sign',
        'file.workspace.upload',
      ],
    },
    'GM Safety': {
      displayName: 'General Manager (Safety HQ)',
      description: 'HQ head of Safety & Mine Conservation; provides mine boundary safety clearance and DGMS compliance',
      permissions: baseViewPerms,
    },

    // ── Apex & System Roles ─────────────────────────────────────────────────
    'Director': {
      displayName: 'Director / CMD',
      description: 'Apex corporate authority; approves Board Deviations, Section 11 final sanctions, and high-value awards',
      // Note on asymmetry: Director holds all operational & business hotfix permissions,
      // but 'role.manage' is strictly restricted to administrative roles (Super Administrator)
      // preserving separation of duty between business governance and system RBAC administration.
      permissions: [...CANONICAL_PERMS, ...HOTFIX_PERMS.filter((p) => p !== 'role.manage')],
    },
    'Super Administrator': {
      displayName: 'System Super Administrator',
      description: 'Full administrative control over all modules, workflows, configurations, and user assignments',
      // Privilege (A2): Super Administrator is the ONLY role holding '*'.
      permissions: [...CANONICAL_PERMS, ...HOTFIX_PERMS, ...adminPerms, WILDCARD_PERMISSION],
    },
    'Deo': {
      displayName: 'Data Entry Operator (DEO)',
      description: 'View-only data operator across modules',
      permissions: baseViewPerms,
    },

    // ── Backward Compatible Aliases ─────────────────────────────────────────
    'Unit Officer': {
      displayName: 'Unit Officer (Surveyor / Nodal)',
      description: 'Legacy composite unit officer role with surveying, clerk, and submission capabilities',
      permissions: [
        ...unitOperatorPerms,
        'form_xvi.sign.surveyor',
        'form_vii.sign.purchasing_land_clerk',
        'form_vii.sign.purchasing_survey_officer',
        'form_i.sign.land_clerk',
        'form_i.sign.surveyor',
        'form_ii.sign.land_clerk',
        'form_ii.sign.surveyor',
        'form_iv.sign.surveyor',
        'form_v.sign.land_clerk',
        'form_vi.sign.land_clerk',
        'form_vi.sign.surveyor',
        'form_viii.sign.land_clerk',
        'form_viii.sign.surveyor',
        'form_ix.sign.land_clerk',
        'form_x.sign.land_clerk',
        'form_x.sign.surveyor',
        'form_xi.sign.surveyor',
        'form_xii.sign.land_clerk',
        'form_xv.sign.surveyor',
        'form_xva.sign.surveyor',
        'form_xvii.sign.land_clerk',
        'form_xvii.sign.surveyor',
        'form_xviii.sign.land_clerk',
        'form_a.sign.land_clerk',
        'form_a.sign.surveyor',
        'form_b.sign.surveyor',
        'form_c.sign.unit_officer',
        'form_d.sign.surveyor',
      ],
    },
    'Area Officer': {
      displayName: 'Area Officer (ALDO / Reviewer)',
      description: 'Legacy composite area officer role with area land vetting and recommendation permissions',
      permissions: [
        ...areaReviewerPerms,
        'form_vii.sign.purchasing_area_land_officer',
        'form_xxii.sign.area_land_officer',
        'form_iii.sign.area_land_officer',
        'form_iv.sign.area_land_officer',
        'form_iv_possession.sign.area_land_officer',
        'form_v.sign.area_land_officer',
        'form_viii.sign.area_land_officer',
        'form_ix.sign.area_land_officer',
        'form_x.sign.area_land_officer',
        'form_x.sign.area_personnel_manager',
        'form_xi.sign.area_land_officer',
        'form_xii.sign.area_land_officer',
        'form_xii.sign.area_personnel_manager',
        'form_xiii.sign.area_land_officer',
        'form_xv.sign.area_land_officer',
        'form_xva.sign.area_land_officer',
        'form_xvii.sign.area_land_officer',
        'form_xvii.sign.area_personnel_manager',
        'form_xviii.sign.area_land_officer',
        'form_xviii.sign.area_personnel_manager',
        'form_xix.sign.area_land_officer',
        'form_xxi.sign.area_land_officer',
        'form_xxiii.sign.area_land_officer',
        'form_c.sign.area_personnel_manager',
        'form_d.sign.area_land_officer',
        'attestation_form.sign.area_land_officer',
      ],
    },
  }

export async function seedRole(db: PrismaClient) {
  console.log('Seeding Enterprise RBAC Hierarchy...')

  for (const name of SEEDED_PERMISSIONS) {
    await db.permission.upsert({
      where: { name_guard_name: { name, guard_name: 'web' } },
      update: { updt_ts: new Date() },
      create: { permission_id: randomUUID(), name, guard_name: 'web', updt_ts: new Date() }
    })
  }

  const roleIds: Record<string, string> = {}
  for (const [roleName, roleDef] of Object.entries(roleDefinitions)) {
    const role = await db.role.upsert({
      where: { name_guard_name: { name: roleName, guard_name: 'web' } },
      update: {
        display_name: roleDef.displayName,
        description: roleDef.description,
        updt_ts: new Date(),
      },
      create: {
        role_id: randomUUID(),
        name: roleName,
        display_name: roleDef.displayName,
        description: roleDef.description,
        guard_name: 'web',
        updt_ts: new Date(),
      },
    })
    roleIds[roleName] = role.role_id

    for (const pName of roleDef.permissions) {
      const p = await db.permission.findUnique({ where: { name_guard_name: { name: pName, guard_name: 'web' } } })
      if (p) {
        await db.role_has_permission.upsert({
          where: { role_id_permission_id: { role_id: role.role_id, permission_id: p.permission_id } },
          update: { updt_ts: new Date() },
          create: { role_id: role.role_id, permission_id: p.permission_id, updt_ts: new Date() }
        })
      }
    }
  }

  // ── Hierarchy tier grants (A7: tiers are PERMISSIONS) ────────────────────
  // Grant the tier closure to each role by canonical role.name — AFTER roleIds
  // is populated by the loop above.
  for (const [roleName, tier] of Object.entries(ROLE_TIER_GRANTS)) {
    const roleId = roleIds[roleName]
    if (!roleId) continue
    for (const tierCode of TIER_CLOSURE[tier]) {
      const tierPerm = await db.permission.findUnique({
        where: { name_guard_name: { name: tierCode, guard_name: 'web' } }
      })
      if (tierPerm) {
        await db.role_has_permission.upsert({
          where: { role_id_permission_id: { role_id: roleId, permission_id: tierPerm.permission_id } },
          update: { updt_ts: new Date() },
          create: { role_id: roleId, permission_id: tierPerm.permission_id, updt_ts: new Date() }
        })
      }
    }
  }

  // ── Wildcard privilege grant (A2: privilege = holding '*') ───────────────
  // Super Administrator is privileged because it HOLDS '*', never because of
  // its role name (privilege.ts is a wildcard-only predicate).
  // Upsert (not find): '*' no longer sits in the shared perms loop, so on a
  // fresh DB this is what creates the permission row.
  const wildcardPerm = await db.permission.upsert({
    where: { name_guard_name: { name: WILDCARD_PERMISSION, guard_name: 'web' } },
    update: { updt_ts: new Date() },
    create: { permission_id: randomUUID(), name: WILDCARD_PERMISSION, guard_name: 'web', updt_ts: new Date() },
  })
  const superAdminRoleId = roleIds[ROLE_NAMES.SUPER_ADMIN]
  if (wildcardPerm && superAdminRoleId) {
    await db.role_has_permission.upsert({
      where: { role_id_permission_id: { role_id: superAdminRoleId, permission_id: wildcardPerm.permission_id } },
      update: { updt_ts: new Date() },
      create: { role_id: superAdminRoleId, permission_id: wildcardPerm.permission_id, updt_ts: new Date() }
    })

    // Drift self-healing: revoke '*' from ANY role other than Super
    // Administrator (e.g. grants written by earlier seed bugs or by hand —
    // exactly one wildcard holder is an invariant, not a convention).
    await db.role_has_permission.deleteMany({
      where: { permission_id: wildcardPerm.permission_id, role_id: { not: superAdminRoleId } }
    })
  }

  // Also normalize legacy gm_lre row if it exists
  const legacyGmLre = await db.role.findFirst({ where: { name: 'gm_lre' } })
  if (legacyGmLre && roleIds['GM LRE']) {
    await db.role.update({
      where: { role_id: legacyGmLre.role_id },
      data: { display_name: 'General Manager (Land & Revenue HQ)', description: 'GM HQ Officer' }
    }).catch(() => null)
  }

  await db.model_has_role.deleteMany({})

  const userMappings: Record<string, string> = {
    // Note: cmd@coalrr.gov.in removed - apex authorities have zero interactive login accounts
    'gm.planning@coalrr.gov.in': 'GM Planning',
    'gm.lre@coalrr.gov.in':      'GM LRE',
    'gm.finance@coalrr.gov.in':  'GM Finance',
    'gm.safety@coalrr.gov.in':   'GM Safety',
    'landofficer.lre@coalrr.gov.in': 'Land Officer LRE',
    'area@coalrr.gov.in':        'Area Land Officer',
    'areagm@coalrr.gov.in':      'Area General Manager',
    'landcell@coalrr.gov.in':    'Area Land Cell Member',
    'unit@coalrr.gov.in':        'Surveyor',
    'landclerk@coalrr.gov.in':   'Land Clerk',
    'manager@coalrr.gov.in':     'Colliery Manager',
    'agent@coalrr.gov.in':       'Project Agent',
    'superadmin@coalrr.in':      'Super Administrator',
  }

  const users = await db.user.findMany()
  for (const user of users) {
    if (!user.email) continue
    const assignedRoleName = userMappings[user.email] || 'Super Administrator'
    const assignedRoleId = roleIds[assignedRoleName]

    if (assignedRoleId) {
      await db.model_has_role.upsert({
        where: { role_id_model_type_model_id: { model_id: user.user_id.toString(), model_type: 'user', role_id: assignedRoleId } },
        update: { updt_ts: new Date() },
        create: { model_id: user.user_id.toString(), model_type: 'user', role_id: assignedRoleId, updt_ts: new Date() }
      })
    }
  }

  console.log('✅ Enterprise RBAC Seeded Successfully with all Unit, Area & HQ Roles!')
}

if (require.main === module || (typeof process !== 'undefined' && process.argv[1]?.includes('role.seed'))) {
  const client = createRawPrismaClient()
  seedRole(client)
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
    .finally(async () => {
      await client.$disconnect()
    })
}
