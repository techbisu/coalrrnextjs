import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DocumentSignatureRequirementResolver, SignatureRule } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository'

describe('DocumentSignatureRequirementResolver — Canonical State Matching (D3, DEC-21)', () => {
  let mockTemplateRepo: IDocumentTemplateRepository
  let resolver: DocumentSignatureRequirementResolver

  beforeEach(() => {
    vi.clearAllMocks()

    mockTemplateRepo = {
      findByCode: vi.fn(),
      findAll: vi.fn(),
      findSignatureRules: vi.fn(),
    } as unknown as IDocumentTemplateRepository

    resolver = new DocumentSignatureRequirementResolver(mockTemplateRepo)
  })

  it('matches exact canonical state_code (e.g. CBA_PREPARATION)', async () => {
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.surveyor',
        workflow_state: 'CBA_PREPARATION',
        display_order: 1,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    const res = await resolver.resolve('FORM_VII', [], 'CBA_PREPARATION')

    expect(res.hasSignatureRules).toBe(true)
    expect(res.currentStageRequiredRules).toHaveLength(1)
    expect(res.currentStageRequiredRules[0].sig_permission).toBe('form_vii.sign.surveyor')
    expect(res.totalRequired).toBe(1)
    expect(res.completedCount).toBe(0)
    expect(res.allCurrentStageSatisfied).toBe(false)
  })

  it('rejects mismatched states: rule for CBA_UNIT_VERIFICATION does not apply during CBA_PREPARATION', async () => {
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.unit_manager',
        workflow_state: 'CBA_UNIT_VERIFICATION',
        display_order: 1,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    const res = await resolver.resolve('FORM_VII', [], 'CBA_PREPARATION')

    expect(res.hasSignatureRules).toBe(true)
    expect(res.currentStageRequiredRules).toHaveLength(0)
    expect(res.totalRequired).toBe(0)
    expect(res.allCurrentStageSatisfied).toBe(true)
  })

  it('applies universal rules (workflow_state: null) across all workflow states', async () => {
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.surveyor',
        workflow_state: null,
        display_order: 1,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    const resPrep = await resolver.resolve('FORM_VII', [], 'CBA_PREPARATION')
    expect(resPrep.currentStageRequiredRules).toHaveLength(1)

    const resVetting = await resolver.resolve('FORM_VII', [], 'CBA_AREA_VERIFICATION')
    expect(resVetting.currentStageRequiredRules).toHaveLength(1)

    const resDisburse = await resolver.resolve('FORM_VII', [], 'FINANCE_APPROVED')
    expect(resDisburse.currentStageRequiredRules).toHaveLength(1)
  })

  it('eliminates fuzzy alias leaks: "drafting" does NOT accidentally activate CBA_UNIT_VERIFICATION', async () => {
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.unit_manager',
        workflow_state: 'CBA_UNIT_VERIFICATION',
        display_order: 1,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    // In legacy fuzzy alias logic, "drafting" or "unitsubmitted" had broad cross-matches.
    // Under exact canonical matching, "drafting" only matches rules with workflow_state: "drafting" or null.
    const res = await resolver.resolve('FORM_VII', [], 'drafting')

    expect(res.currentStageRequiredRules).toHaveLength(0)
    expect(res.allCurrentStageSatisfied).toBe(true)
  })

  it('correctly ranks mode affinity: exact state match (rank 0) beats same mode prefix (rank 1) and foreign (rank 3)', async () => {
    // Two rules for the same permission key with different workflow_states
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.officer',
        workflow_state: 'CBA_UNIT_VERIFICATION',
        display_order: 2,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.officer',
        workflow_state: 'CBA_PREPARATION',
        display_order: 1,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.officer',
        workflow_state: 'DP_PREPARATION',
        display_order: 3,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    const res = await resolver.resolve('FORM_VII', [], 'CBA_PREPARATION')

    // Only the best matching variant survives deduplication for form_vii.sign.officer
    expect(res.allRules).toHaveLength(1)
    expect(res.allRules[0].workflow_state).toBe('CBA_PREPARATION')
    expect(res.currentStageRequiredRules).toHaveLength(1)
  })

  it('marks allCurrentStageSatisfied when all stage-required signatures are applied', async () => {
    const rules: SignatureRule[] = [
      {
        sig_permission: 'form_vii.sign.surveyor',
        workflow_state: 'CBA_PREPARATION',
        display_order: 1,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.land_officer',
        workflow_state: 'CBA_PREPARATION',
        display_order: 2,
        is_required: true,
      },
    ]

    vi.mocked(mockTemplateRepo.findSignatureRules).mockResolvedValue(rules as any)

    const appliedSignatures = [
      { sig_permission: 'form_vii.sign.surveyor', signedAt: new Date().toISOString() },
      { sig_permission: 'form_vii.sign.land_officer', signedAt: new Date().toISOString() },
    ]

    const res = await resolver.resolve('FORM_VII', appliedSignatures, 'CBA_PREPARATION')

    expect(res.totalRequired).toBe(2)
    expect(res.completedCount).toBe(2)
    expect(res.allCurrentStageSatisfied).toBe(true)
    expect(res.nextPendingRule).toBeNull()
  })
})
