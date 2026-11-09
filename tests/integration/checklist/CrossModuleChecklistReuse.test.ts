/**
 * tests/integration/checklist/CrossModuleChecklistReuse.test.ts
 *
 * Phase 5 Plan 5.2 (Wave 2 - Task 3 / T3):
 * Cross-Module Checklist Engine Reuse Integration Tests
 *
 * Validates that GetChecklistStatusUseCase, UpdateChecklistSubmissionUseCase,
 * and GenericChecklistWorkspace operate seamlessly across secondary platform modules:
 * 1. Compensation Payroll (MODULE_CODES.COMPENSATION_PAYROLL / CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL)
 * 2. Employment Applications (MODULE_CODES.EMPLOYMENT_APP / CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION)
 * 3. Form-I Citizen Claims (MODULE_CODES.FORM_I_CLAIM / CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM)
 * 4. GenericChecklistWorkspace Polymorphism (props, queryKeys, SSE subscription URL, no proposal assumptions)
 */

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import type { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ChecklistIntegrityService } from '@/core/checklist/services/ChecklistIntegrityService'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { realtimePool } from '@/shared/utils/realtime-client'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import { Audit } from '@/core/audit/services/AuditService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

// ── Mock Infrastructure & Dependencies ────────────────────────────────────

vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string) => key,
}))

vi.mock('@/app/actions/checklist.actions', () => ({
  updateChecklistSubmission: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    checklist_entity_context: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    acq_proposal: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    workflow_task: {
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
    },
    process_instance: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    user_org_scope: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

// Mock EventSource for GenericChecklistWorkspace SSE tests
class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners: Record<string, ((event: any) => void)[]> = {}
  closed = false

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(event: string, handler: (event: any) => void) {
    if (!this.listeners[event]) {
      this.listeners[event] = []
    }
    this.listeners[event].push(handler)
  }

  removeEventListener(event: string, handler: (event: any) => void) {
    if (this.listeners[event]) {
      this.listeners[event] = this.listeners[event].filter((h) => h !== handler)
    }
  }

  emit(event: string, data: any) {
    const handlers = this.listeners[event] || []
    for (const h of handlers) {
      h({ data: JSON.stringify(data) })
    }
  }

  close() {
    this.closed = true
  }
}

// ── Canonical Test Rules for Secondary Modules ─────────────────────────────

const PAYROLL_RULES = [
  {
    id: 'c1000000-0000-0000-0000-000000000001',
    chk_id: 'c1000000-0000-0000-0000-000000000001',
    chk_code: 'PAYROLL_VALUATION_APPROVED',
    module_code: MODULE_CODES.COMPENSATION_PAYROLL,
    title: 'Compensation Valuation Approval',
    description: 'Statutory valuation vetted by Competent Authority / CALA',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'c1000000-0000-0000-0000-000000000002',
    chk_id: 'c1000000-0000-0000-0000-000000000002',
    chk_code: 'PAYROLL_FUNDS_COMMITTED',
    module_code: MODULE_CODES.COMPENSATION_PAYROLL,
    title: 'Disbursement Funds Commitment',
    description: 'Confirmation that escrow funds are deposited and allocated',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'c1000000-0000-0000-0000-000000000003',
    chk_id: 'c1000000-0000-0000-0000-000000000003',
    chk_code: 'ANTI_DUPLICATION_CERT_SIGNED',
    module_code: MODULE_CODES.COMPENSATION_PAYROLL,
    title: 'Anti-Duplication Indemnity Certificate',
    description: 'Signed affidavit confirming zero duplicate compensation claims',
    requirement_type: 'document',
    is_mandatory: false,
  },
]

const EMPLOYMENT_RULES = [
  {
    id: 'e1000000-0000-0000-0000-000000000001',
    chk_id: 'e1000000-0000-0000-0000-000000000001',
    chk_code: 'ONE_JOB_PAN_VERIFIED',
    module_code: MODULE_CODES.EMPLOYMENT_APP,
    title: 'One Job Per PAN Verification (BR-1)',
    description: 'Strict statutory assertion that nominee PAN has zero prior colliery jobs',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'e1000000-0000-0000-0000-000000000002',
    chk_id: 'e1000000-0000-0000-0000-000000000002',
    chk_code: 'NOMINEE_FITNESS_CERT',
    module_code: MODULE_CODES.EMPLOYMENT_APP,
    title: 'Medical Fitness Certificate',
    description: 'Form-O medical examination conducted by accredited medical board',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'e1000000-0000-0000-0000-000000000003',
    chk_id: 'e1000000-0000-0000-0000-000000000003',
    chk_code: 'REVENUE_AFFIDAVIT',
    module_code: MODULE_CODES.EMPLOYMENT_APP,
    title: 'Revenue Authority Land Loser Affidavit',
    description: 'First Class Magistrate attested family lineage certificate',
    requirement_type: 'document',
    is_mandatory: true,
  },
]

const CLAIM_RULES = [
  {
    id: 'f1000000-0000-0000-0000-000000000001',
    chk_id: 'f1000000-0000-0000-0000-000000000001',
    chk_code: 'CITIZEN_AADHAAR_KYC',
    module_code: MODULE_CODES.FORM_I_CLAIM,
    title: 'Citizen Aadhaar e-KYC Verification',
    description: 'Cryptographically verified UIDAI authentication proof',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'f1000000-0000-0000-0000-000000000002',
    chk_id: 'f1000000-0000-0000-0000-000000000002',
    chk_code: 'KHATIAN_TITLE_VERIFIED',
    module_code: MODULE_CODES.FORM_I_CLAIM,
    title: 'Khatian Title Deed & Mutation Verification',
    description: 'Land record match against official State RoR (Record of Rights)',
    requirement_type: 'document',
    is_mandatory: true,
  },
  {
    id: 'f1000000-0000-0000-0000-000000000003',
    chk_id: 'f1000000-0000-0000-0000-000000000003',
    chk_code: 'POSSESSION_NOTICE_ISSUED',
    module_code: MODULE_CODES.FORM_I_CLAIM,
    title: 'Possession Notice Acknowledgment',
    description: 'Formal acknowledgment of notice issued under applicable tenancy provisions',
    requirement_type: 'document',
    is_mandatory: false,
  },
]

// ── In-Memory Repository Helper ───────────────────────────────────────────

function createInMemoryChecklistRepository(initialRules: any[] = []): IChecklistRepository & {
  submissions: any[]
  rules: any[]
} {
  const rules = [...initialRules]
  const submissions: any[] = []

  return {
    rules,
    submissions,
    findRulesByModule: vi.fn(async (moduleCode: string) => {
      return rules.filter((r) => r.module_code === moduleCode)
    }),
    findSubmissions: vi.fn(async (checkableType: string, checkableId: string) => {
      return submissions.filter(
        (s) => s.checkable_type === checkableType && s.checkable_id === checkableId
      )
    }),
    findSubmission: vi.fn(async (ruleId: string, checkableType: string, checkableId: string) => {
      return (
        submissions.find(
          (s) =>
            ((s.chk_id || s.requirement_id) === ruleId) &&
            s.checkable_type === checkableType &&
            s.checkable_id === checkableId
        ) || null
      )
    }),
    upsertSubmission: vi.fn(async (data: any) => {
      const chkId = data.chk_id || data.requirement_id
      const existingIdx = submissions.findIndex(
        (s) =>
          ((s.chk_id || s.requirement_id) === chkId) &&
          s.checkable_type === data.checkable_type &&
          s.checkable_id === data.checkable_id
      )
      const record = {
        checklist_submission_id: `sub_${submissions.length + 1}`,
        ...data,
      }
      if (existingIdx >= 0) {
        submissions[existingIdx] = record
      } else {
        submissions.push(record)
      }
      return record
    }),
    findFileRecord: vi.fn(async (documentId: string) => ({
      file_id: documentId,
      virus_scan_status: 'clean',
    })),
  }
}

// ── Test Suites ───────────────────────────────────────────────────────────

describe('Plan 5.2 (Wave 2 - Task 3 / T3): Cross-Module Checklist Engine Reuse Integration Tests', () => {
  let originalEventSource: any
  let registry: ChecklistContextRegistry

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(Audit, 'logCustomAction').mockResolvedValue(undefined)
    MockEventSource.instances = []
    originalEventSource = (globalThis as any).EventSource
    ;(globalThis as any).EventSource = MockEventSource as any
    registry = new ChecklistContextRegistry()

    // Mock fetch for REST queries in workspace
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [],
        stages: [{ code: 'OPERATIONAL', label: 'Operational Clearances & Requirements', order: 1, items: [] }],
        currentStage: { code: 'OPERATIONAL', label: 'Operational Clearances & Requirements', stepOrder: 1 },
      }),
    })
  })

  afterEach(() => {
    ;(globalThis as any).EventSource = originalEventSource
  })

  // ── 1. Compensation Payroll Module ──────────────────────────────────────

  describe('Module 1: Compensation Payroll (COMPENSATION_PAYROLL)', () => {
    it('evaluates status cleanly with OPERATIONAL fallback stage and generic context resolution', async () => {
      const repo = createInMemoryChecklistRepository(PAYROLL_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)

      const result = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
      })

      expect(result.isSuccess).toBe(true)
      const data = result.value

      // Assert fallback to OPERATIONAL stage (Order 1) per spec
      expect(data.currentStage).toEqual({
        code: 'OPERATIONAL',
        label: 'Operational Clearances & Requirements',
        stepOrder: 1,
      })
      expect(data.stages).toHaveLength(1)
      expect(data.stages[0].code).toBe('OPERATIONAL')
      expect(data.stages[0].status).toBe('CURRENT')
      expect(data.stages[0].isReadOnly).toBe(false)

      // All 3 payroll rules rendered under OPERATIONAL stage
      expect(data.items).toHaveLength(3)
      expect(data.items.map((i: any) => i.chkCode)).toEqual([
        'PAYROLL_VALUATION_APPROVED',
        'PAYROLL_FUNDS_COMMITTED',
        'ANTI_DUPLICATION_CERT_SIGNED',
      ])

      // Initially unsatisfied
      expect(data.isCurrentStageComplete).toBe(false)
      expect(data.isCumulativeComplete).toBe(false)
    })

    it('submits requirement PAYROLL_VALUATION_APPROVED with deterministic SHA-256 hash and dispatches event', async () => {
      const repo = createInMemoryChecklistRepository(PAYROLL_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)
      const updateUseCase = new UpdateChecklistSubmissionUseCase(repo, registry, getStatusUseCase)

      const submissionPayload = {
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        chk_id: 'PAYROLL_VALUATION_APPROVED',
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
        documentId: 'doc-val-001',
        userInput: {
          approvedAmount: 4500000,
          awardReference: 'CALA/DHN/2026/094',
          valuerRegistrationNumber: 'VAL-78901',
        },
        userId: 'officer-la-42',
      }

      const updateResult = await updateUseCase.execute(submissionPayload)
      expect(updateResult.isSuccess).toBe(true)

      // Verify persistence in repository
      expect(repo.submissions).toHaveLength(1)
      const persisted = repo.submissions[0]
      expect(persisted.chk_id).toBe('c1000000-0000-0000-0000-000000000001')
      expect(persisted.checkable_type).toBe(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL)
      expect(persisted.checkable_id).toBe('pay-001')
      expect(persisted.status).toBe('SUBMITTED')
      expect(persisted.document_id).toBe('doc-val-001')

      // Verify deterministic SHA-256 hash generation
      const expectedHash = ChecklistIntegrityService.computeSubmissionHash({
        chkId: 'c1000000-0000-0000-0000-000000000001',
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
        documentId: 'doc-val-001',
        userInput: submissionPayload.userInput,
        entryBy: 'officer-la-42',
      })
      expect(persisted.user_input.submission_hash).toBe(expectedHash)
      expect(persisted.user_input.submissionHash).toBe(expectedHash)
      expect(expectedHash).toMatch(/^[0-9a-f]{64}$/)

      // Verify EventBus published CHECKLIST_ITEM_SUBMITTED with compensation payroll module code
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
          module: MODULE_CODES.COMPENSATION_PAYROLL,
          entity_id: 'pay-001',
          user_id: 'officer-la-42',
          data: expect.objectContaining({
            chk_id: 'c1000000-0000-0000-0000-000000000001',
            checkable_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
            checkable_id: 'pay-001',
            status: 'SUBMITTED',
            document_id: 'doc-val-001',
          }),
        })
      )

      // Verify Audit custom action logged
      expect(Audit.logCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({
          activity: 'CHECKLIST_SUBMITTED',
          userId: 'officer-la-42',
          chkId: 'c1000000-0000-0000-0000-000000000001',
          checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          checkableId: 'pay-001',
          submissionHash: expectedHash,
        })
      )

      // Re-query status and verify satisfied item
      const statusAfter = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
      })
      expect(statusAfter.isSuccess).toBe(true)
      const valItem = statusAfter.value.items.find(
        (i: any) => i.chkCode === 'PAYROLL_VALUATION_APPROVED'
      )
      expect(valItem.isSatisfied).toBe(true)
      expect(valItem.satisfactionReason).toBe('SUBMITTED')
      // Second mandatory item PAYROLL_FUNDS_COMMITTED is still unsatisfied
      expect(statusAfter.value.isCurrentStageComplete).toBe(false)
    })

    it('achieves stage completion when all mandatory payroll items are satisfied', async () => {
      const repo = createInMemoryChecklistRepository(PAYROLL_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)
      const updateUseCase = new UpdateChecklistSubmissionUseCase(repo, registry, getStatusUseCase)

      // Submit both mandatory requirements (VALUATION + FUNDS)
      await updateUseCase.execute({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        chk_id: 'c1000000-0000-0000-0000-000000000001',
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
        documentId: 'doc-val-001',
        userId: 'officer-1',
      })
      await updateUseCase.execute({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        chk_id: 'c1000000-0000-0000-0000-000000000002',
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
        documentId: 'doc-funds-002',
        userId: 'officer-1',
      })

      const status = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        checkableId: 'pay-001',
      })

      expect(status.isSuccess).toBe(true)
      expect(status.value.isCurrentStageComplete).toBe(true)
      expect(status.value.isCumulativeComplete).toBe(true)
    })
  })

  // ── 2. Employment Applications Module ────────────────────────────────────

  describe('Module 2: Employment Applications (EMPLOYMENT_APP)', () => {
    it('evaluates employment application rules including BR-1 One Job Per PAN assertion', async () => {
      const repo = createInMemoryChecklistRepository(EMPLOYMENT_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)

      const result = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        checkableId: 'app-001',
      })

      expect(result.isSuccess).toBe(true)
      const data = result.value

      expect(data.currentStage.code).toBe('OPERATIONAL')
      expect(data.items).toHaveLength(3)
      const panRule = data.items.find((i: any) => i.chkCode === 'ONE_JOB_PAN_VERIFIED')
      expect(panRule).toBeDefined()
      expect(panRule.isMandatory).toBe(true)
      expect(panRule.isSatisfied).toBe(false)
    })

    it('submits ONE_JOB_PAN_VERIFIED with voter/PAN verification details, hash, and event dispatch', async () => {
      const repo = createInMemoryChecklistRepository(EMPLOYMENT_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)
      const updateUseCase = new UpdateChecklistSubmissionUseCase(repo, registry, getStatusUseCase)

      const submissionPayload = {
        moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        chk_id: 'ONE_JOB_PAN_VERIFIED',
        checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        checkableId: 'app-001',
        documentId: 'doc-pan-001',
        userInput: {
          panNumber: 'ABCDE1234F',
          nomineeName: 'Ramesh Kumar Murmu',
          databaseClearanceId: 'BR1-CLR-2026-991',
        },
        userId: 'emp-scrutiny-officer',
      }

      const updateResult = await updateUseCase.execute(submissionPayload)
      expect(updateResult.isSuccess).toBe(true)

      // Verify event publication
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
          module: MODULE_CODES.EMPLOYMENT_APP,
          entity_id: 'app-001',
          data: expect.objectContaining({
            chk_id: 'e1000000-0000-0000-0000-000000000001',
            checkable_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            checkable_id: 'app-001',
          }),
        })
      )

      // Verify submission hash
      const persisted = repo.submissions[0]
      expect(persisted.user_input.submission_hash).toBeDefined()
      expect(persisted.user_input.submission_hash.length).toBe(64)
    })

    it('evaluates cumulative stage satisfaction as all 3 employment requirements are completed', async () => {
      const repo = createInMemoryChecklistRepository(EMPLOYMENT_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)
      const updateUseCase = new UpdateChecklistSubmissionUseCase(repo, registry, getStatusUseCase)

      // Submit all 3 rules
      for (const rule of EMPLOYMENT_RULES) {
        await updateUseCase.execute({
          moduleCode: MODULE_CODES.EMPLOYMENT_APP,
          chk_id: rule.id,
          checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          checkableId: 'app-001',
          documentId: `doc-${rule.chk_code}`,
          userId: 'officer-hr',
        })
      }

      const finalStatus = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        checkableId: 'app-001',
      })

      expect(finalStatus.isSuccess).toBe(true)
      expect(finalStatus.value.isCurrentStageComplete).toBe(true)
      expect(finalStatus.value.isCumulativeComplete).toBe(true)
      expect(finalStatus.value.items.every((i: any) => i.isSatisfied)).toBe(true)
    })
  })

  // ── 3. Form-I Citizen Claims Module ──────────────────────────────────────

  describe('Module 3: Form-I Citizen Claims (FORM_I_CLAIM)', () => {
    it('evaluates citizen claim items and maps them polymorphically under OPERATIONAL stage', async () => {
      const repo = createInMemoryChecklistRepository(CLAIM_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)

      const result = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.FORM_I_CLAIM,
        checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
        checkableId: 'claim-001',
      })

      expect(result.isSuccess).toBe(true)
      const data = result.value

      expect(data.currentStage.code).toBe('OPERATIONAL')
      expect(data.items).toHaveLength(3)
      expect(data.items.map((i: any) => i.chkCode)).toEqual([
        'CITIZEN_AADHAAR_KYC',
        'KHATIAN_TITLE_VERIFIED',
        'POSSESSION_NOTICE_ISSUED',
      ])
      expect(data.isCurrentStageComplete).toBe(false)
    })

    it('submits citizen KYC requirement with SHA-256 integrity hash and module-scoped audit log', async () => {
      const repo = createInMemoryChecklistRepository(CLAIM_RULES)
      const getStatusUseCase = new GetChecklistStatusUseCase(repo, registry)
      const updateUseCase = new UpdateChecklistSubmissionUseCase(repo, registry, getStatusUseCase)

      const submissionPayload = {
        moduleCode: MODULE_CODES.FORM_I_CLAIM,
        chk_id: 'CITIZEN_AADHAAR_KYC',
        checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
        checkableId: 'claim-001',
        documentId: 'doc-kyc-901',
        userInput: {
          aadhaarLast4: '9876',
          ekycTimestamp: '2026-10-29T10:00:00Z',
          uidaiTxnId: 'TXN-UIDAI-788910',
        },
        userId: 'citizen-claimant-1',
      }

      const updateResult = await updateUseCase.execute(submissionPayload)
      expect(updateResult.isSuccess).toBe(true)

      // Event published with FORM_I_CLAIM
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
          module: MODULE_CODES.FORM_I_CLAIM,
          entity_id: 'claim-001',
        })
      )

      // Audit logged with FORM_I_CLAIM checkableType
      expect(Audit.logCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({
          activity: 'CHECKLIST_SUBMITTED',
          checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
          checkableId: 'claim-001',
          userId: 'citizen-claimant-1',
        })
      )

      // Verify that status reflects completed KYC
      const statusAfter = await getStatusUseCase.execute({
        moduleCode: MODULE_CODES.FORM_I_CLAIM,
        checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
        checkableId: 'claim-001',
      })
      const kycItem = statusAfter.value.items.find((i: any) => i.chkCode === 'CITIZEN_AADHAAR_KYC')
      expect(kycItem.isSatisfied).toBe(true)
    })
  })

  // ── 4. GenericChecklistWorkspace Polymorphism ────────────────────────────

  describe('Module 4: GenericChecklistWorkspace Polymorphism & Workspace Binding', () => {
    it('binds correct React Query key and SSE subscription URL for COMPENSATION_PAYROLL', () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

      const { unmount } = render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(GenericChecklistWorkspace, {
            moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
            checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
            checkableId: 'pay-001',
          })
        )
      )

      expect(MockEventSource.instances).toHaveLength(1)
      const es = MockEventSource.instances[0]

      // Verify SSE stream connection URL
      expect(es.url).toContain('/api/workflow/realtime/stream')
      expect(es.url).toContain(`entityType=${encodeURIComponent(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL)}`)
      expect(es.url).toContain('entityId=pay-001')

      // Emit event and verify query key invalidation
      act(() => {
        es.emit('CHECKLIST_UPDATED', { checkable_id: 'pay-001' })
      })

      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [
          'checklist',
          MODULE_CODES.COMPENSATION_PAYROLL,
          CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          'pay-001',
        ],
      })

      unmount()
      realtimePool.reset()
      expect(es.closed).toBe(true)
    })

    it('binds correct React Query key and SSE subscription URL for EMPLOYMENT_APP', () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

      const { unmount } = render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(GenericChecklistWorkspace, {
            moduleCode: MODULE_CODES.EMPLOYMENT_APP,
            checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            checkableId: 'app-001',
          })
        )
      )

      expect(MockEventSource.instances).toHaveLength(1)
      const es = MockEventSource.instances[0]

      expect(es.url).toContain(`entityType=${encodeURIComponent(CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION)}`)
      expect(es.url).toContain('entityId=app-001')

      act(() => {
        es.emit('CHECKLIST_UPDATED', { checkable_id: 'app-001' })
      })

      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [
          'checklist',
          MODULE_CODES.EMPLOYMENT_APP,
          CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          'app-001',
        ],
      })

      unmount()
    })

    it('binds correct React Query key and SSE subscription URL for FORM_I_CLAIM', () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

      const { unmount } = render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(GenericChecklistWorkspace, {
            moduleCode: MODULE_CODES.FORM_I_CLAIM,
            checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
            checkableId: 'claim-001',
          })
        )
      )

      expect(MockEventSource.instances).toHaveLength(1)
      const es = MockEventSource.instances[0]

      expect(es.url).toContain(`entityType=${encodeURIComponent(CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM)}`)
      expect(es.url).toContain('entityId=claim-001')

      act(() => {
        es.emit('CHECKLIST_STAGE_SATISFIED', { checkable_id: 'claim-001' })
      })

      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [
          'checklist',
          MODULE_CODES.FORM_I_CLAIM,
          CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
          'claim-001',
        ],
      })

      unmount()
    })

    it('renders cleanly with zero crashes or exceptions when proposalContext is completely omitted', () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

      // Render all 3 non-proposal workspaces without proposalContext
      expect(() => {
        const { unmount: u1 } = render(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(GenericChecklistWorkspace, {
              moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
              checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
              checkableId: 'pay-001',
            })
          )
        )
        u1()

        const { unmount: u2 } = render(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(GenericChecklistWorkspace, {
              moduleCode: MODULE_CODES.EMPLOYMENT_APP,
              checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              checkableId: 'app-001',
            })
          )
        )
        u2()

        const { unmount: u3 } = render(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(GenericChecklistWorkspace, {
              moduleCode: MODULE_CODES.FORM_I_CLAIM,
              checkableType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
              checkableId: 'claim-001',
            })
          )
        )
        u3()
      }).not.toThrow()
    })
  })
})

