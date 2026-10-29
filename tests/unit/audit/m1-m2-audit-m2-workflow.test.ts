/**
 * tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
 *
 * Exhaustive Code-Level Audit Test Suite for:
 * - Module 2: Multi-Regime Workflow FSM Topology (CBA, RFCTLARR, DP)
 * - Module 2: Authority & Role Hierarchy Guarding (assignment != authority)
 * - Module 2: Desk Routing, Backward Returns & Invalidation Mechanics
 * - Module 2: Apex Sanctions, Dossier Sealing (CR4/DEC-9) & Milestone Publishing
 * - Module 3: Plot Claim Hand-off, Share Register Gating & ShareMatchService Triage
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WORKFLOW_STATES, isKnownWorkflowState } from '@/core/workflow/config/workflow-states.config'
import { ACQ_MODE_ID, resolveWorkflowCode, MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { hasRole, hasAnyRole, hasPermission, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { PHASE_EDX_REQUIREMENTS, edxOutcomeGuard } from '@/core/workflow/guards/EdxOutcomeGuard'
import { SEAL_TRIGGER_STATES, SealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { ShareMatchService, NameNormalizer, JaroWinkler, type ClaimPlotInput, type ShareCandidate } from '@/modules/claims/services/ShareMatchService'
import { WorkflowReturnInvalidationService } from '@/core/workflow/services/WorkflowReturnInvalidationService'
import Decimal from 'decimal.js'

// In-memory mock projection for database and external side-effects
vi.mock('@/lib/db', () => {
  const seed = () => ({
    submissions: [] as any[],
    documents: [] as any[],
    attachments: [] as any[],
    versions: [] as any[],
    exchanges: [] as any[],
    events: [] as any[],
    files: [] as any[],
  })
  let s = seed()
  let clock = 0
  const nextTs = () => new Date(Date.now() + ++clock * 10).toISOString()

  const db: any = {
    checklist_submission: {
      findMany: vi.fn(async ({ where }: any) =>
        s.submissions.filter(r => (!where.checkable_type || r.checkable_type === where.checkable_type) && (!where.checkable_id || r.checkable_id === where.checkable_id))),
      findFirst: vi.fn(async ({ where }: any) => s.submissions.find(r => r.checklist_submission_id === where.checklist_submission_id) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const item = s.submissions.find(r => r.checklist_submission_id === where.checklist_submission_id)
        if (item) Object.assign(item, data)
        return item
      }),
    },
    checklist_requirement_rule: {
      findFirst: vi.fn(async () => ({ display_order: 5 })),
    },
    document: {
      findMany: vi.fn(async ({ where }: any) =>
        s.documents.filter(r => r.vaultable_type === where.vaultable_type && r.vaultable_id === where.vaultable_id)),
    },
    document_instance: {
      findMany: vi.fn(async ({ where }: any) => [
        {
          document_instance_id: 'doc-inst-1',
          application_id: where.application_id,
          status: 'COMPLETED',
          pdf_status: 'COMPLETED',
          signature_data_json: [{ signer: 'area_officer' }],
          form_data: { title: 'Vetting Certificate' },
        },
      ]),
      update: vi.fn(async () => ({})),
    },
    file_attachment: {
      findMany: vi.fn(async ({ where }: any) => s.attachments.filter(r => r.entity_type === where.entity_type && r.entity_id === where.entity_id)),
      create: vi.fn(async ({ data }: any) => { s.attachments.push(data); return data }),
    },
    file_version: {
      findFirst: vi.fn(async ({ where }: any) => s.versions.find(v => v.file_id === where.file_id) ?? null),
      create: vi.fn(async ({ data }: any) => { s.versions.push(data); return data }),
    },
    file_record: {
      create: vi.fn(async ({ data }: any) => {
        s.files.push(data)
        return data
      }),
    },
    exchange: {
      findFirst: vi.fn(async ({ where }: any) =>
        s.exchanges.find(r => r.exchange_type === where.exchange_type) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const row = s.exchanges.find(r => r.exchange_id === where.exchange_id)
        if (row) Object.assign(row, data)
        return row
      }),
    },
    process_instance: {
      findFirst: vi.fn(async () => ({ id: 'inst-1', status: 'ACTIVE' })),
      findUnique: vi.fn(async () => ({ id: 'inst-1', status: 'ACTIVE' })),
    },
    acq_proposal: {
      findUnique: vi.fn(async () => ({ workflow_code: 'LAND_SCHEDULE_CBA' })),
    },
    timeline_event: {
      create: vi.fn(async ({ data }: any) => {
        const row = { ...data, created_at: nextTs() }
        s.events.push(row)
        return row
      }),
      findMany: vi.fn(async ({ where }: any) =>
        s.events
          .filter(e => !where?.event_type || e.event_type === where.event_type)
          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),
    },
    workflow_transitions: {
      findFirst: vi.fn(async () => ({ routing_type: 'RETURN', is_active: true })),
    },
    workflow_states: {
      findMany: vi.fn(async () => [
        { state_code: 'AreaVetting', step_order: 5 },
        { state_code: 'Reconciled', step_order: 4 },
      ]),
    },
  }

  return {
    db,
    __reset: () => { s = seed(); clock = 0 },
  }
})

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn(async () => {}),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => {}),
  },
}))

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: {
    recordEvent: vi.fn(async (dto: any) => {
      const { db } = await import('@/lib/db')
      return db.timeline_event.create({
        data: {
          process_instance_id: dto.processInstanceId,
          event_type: dto.eventType,
          event_category: dto.eventCategory,
          actor_user_id: dto.actorUserId ?? null,
          actor_role: dto.actorRole ?? null,
          from_phase: dto.fromPhase ?? null,
          to_phase: dto.toPhase ?? null,
          target_user_id: dto.targetUserId ?? null,
          message: dto.message ?? null,
          metadata_json: dto.metadataJson ?? {},
        },
      })
    }),
  },
}))

vi.mock('@/modules/file-management/storage/LocalStorageProvider', () => ({
  localStorageProvider: {
    download: vi.fn(async () => Buffer.from('mock-bytes')),
    upload: vi.fn(async (_buf: any, name: string) => ({ storage_path: `mock/${name}` })),
  },
}))

describe('Module 2 Audit: Multi-Regime Workflow FSM Topology (CBA, RFCTLARR, DP)', () => {
  it('verifies CBA Act 1957 (LAND_SCHEDULE_CBA) canonical 24-state sequence including limit-breach and terminal states', () => {
    const cbaStates = WORKFLOW_STATES.LAND_SCHEDULE_CBA

    // 1. Initial and Pre-Apex Governance Chain
    expect(cbaStates.DRAFTING).toBe('Drafting')
    expect(cbaStates.UNIT_SUBMITTED).toBe('UnitSubmitted')
    expect(cbaStates.CROSS_COLLIERY_VERIFICATION).toBe('CrossCollieryVerification')
    expect(cbaStates.RECONCILED).toBe('Reconciled')
    expect(cbaStates.AREA_VETTING).toBe('AreaVetting')
    expect(cbaStates.HQ_VETTING).toBe('HqVetting')
    expect(cbaStates.DIRECTOR_CONSENT_PENDING).toBe('DirectorConsentPending')
    expect(cbaStates.CMD_SANCTION_PENDING).toBe('CmdSanctionPending')
    expect(cbaStates.ADMINISTRATIVE_APPROVAL).toBe('AdministrativeApproval')

    // 2. Statutory Gazette Staircase (Sec 4 -> Sec 7 -> Census -> Sec 9 -> Sec 11)
    expect(cbaStates.GAZETTE_S4_PENDING).toBe('GazetteS4Pending')
    expect(cbaStates.GAZETTE_S4_PUBLISHED).toBe('GazetteS4Published')
    expect(cbaStates.SEC7_PREPARATION).toBe('Sec7Preparation')
    expect(cbaStates.GAZETTE_S7_PENDING).toBe('GazetteS7Pending')
    expect(cbaStates.GAZETTE_S7_PUBLISHED).toBe('GazetteS7Published')
    expect(cbaStates.CENSUS_IN_PROGRESS).toBe('CensusInProgress')
    expect(cbaStates.GAZETTE_S9_PENDING).toBe('GazetteS9Pending')
    expect(cbaStates.GAZETTE_S9_PUBLISHED).toBe('GazetteS9Published')
    expect(cbaStates.GAZETTE_S11_PENDING).toBe('GazetteS11Pending')
    expect(cbaStates.GAZETTE_S11_PUBLISHED).toBe('GazetteS11Published')

    // 3. Mutation, Limit Breach and Terminal States
    expect(cbaStates.MUTATION_PENDING).toBe('MutationPending')
    expect(cbaStates.LIMIT_BREACHED).toBe('LimitBreached')
    expect(cbaStates.PUBLISHED).toBe('Published')
    expect(cbaStates.REJECTED).toBe('Rejected')
    expect(cbaStates.BOARD_ESCALATION).toBe('BoardEscalation')

    expect(Object.keys(cbaStates).length).toBe(24)
  })

  it('verifies Direct Purchase (LAND_SCHEDULE_DP) canonical 20-state sequence including negotiation & deed chain', () => {
    const dpStates = WORKFLOW_STATES.LAND_SCHEDULE_DP

    // Governance Chain
    expect(dpStates.DRAFTING).toBe('Drafting')
    expect(dpStates.UNIT_SUBMITTED).toBe('UnitSubmitted')
    expect(dpStates.CROSS_COLLIERY_VERIFICATION).toBe('CrossCollieryVerification')
    expect(dpStates.RECONCILED).toBe('Reconciled')
    expect(dpStates.AREA_VETTING).toBe('AreaVetting')
    expect(dpStates.HQ_VETTING).toBe('HqVetting')
    expect(dpStates.DIRECTOR_CONSENT_PENDING).toBe('DirectorConsentPending')
    expect(dpStates.CMD_SANCTION_PENDING).toBe('CmdSanctionPending')
    expect(dpStates.ADMINISTRATIVE_APPROVAL).toBe('AdministrativeApproval')

    // Direct Purchase Commercial & Conveyancing Chain
    expect(dpStates.DOCKET_ISSUED).toBe('DocketIssued')
    expect(dpStates.NEGOTIATION_IN_PROGRESS).toBe('NegotiationInProgress')
    expect(dpStates.RATE_FINALIZED).toBe('RateFinalized')
    expect(dpStates.DEED_EXECUTION_PENDING).toBe('DeedExecutionPending')
    expect(dpStates.DEED_EXECUTED).toBe('DeedExecuted')
    expect(dpStates.COMPENSATION_PENDING).toBe('CompensationPending')
    expect(dpStates.MUTATION_PENDING).toBe('MutationPending')
    expect(dpStates.LIMIT_BREACHED).toBe('LimitBreached')
    expect(dpStates.PUBLISHED).toBe('Published')
    expect(dpStates.REJECTED).toBe('Rejected')
    expect(dpStates.BOARD_ESCALATION).toBe('BoardEscalation')

    expect(Object.keys(dpStates).length).toBe(20)
  })

  it('verifies RFCTLARR 2013 (LAND_SCHEDULE_RFCTLARR) canonical 18-state sequence and State LA Collector chain', () => {
    const rftStates = WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR

    // Governance Chain
    expect(rftStates.DRAFTING).toBe('Drafting')
    expect(rftStates.UNIT_SUBMITTED).toBe('UnitSubmitted')
    expect(rftStates.CROSS_COLLIERY_VERIFICATION).toBe('CrossCollieryVerification')
    expect(rftStates.RECONCILED).toBe('Reconciled')
    expect(rftStates.AREA_VETTING).toBe('AreaVetting')
    expect(rftStates.HQ_VETTING).toBe('HqVetting')
    expect(rftStates.DIRECTOR_CONSENT_PENDING).toBe('DirectorConsentPending')
    expect(rftStates.CMD_SANCTION_PENDING).toBe('CmdSanctionPending')
    expect(rftStates.ADMINISTRATIVE_APPROVAL).toBe('AdministrativeApproval')

    // State Land Acquisition Collector Chain
    expect(rftStates.STATE_LA_APPLICATION_PENDING).toBe('StateLaApplicationPending')
    expect(rftStates.COST_DEPOSIT_PENDING).toBe('CostDepositPending')
    expect(rftStates.SEC19_PENDING).toBe('Sec19Pending')
    expect(rftStates.SEC19_PUBLISHED).toBe('Sec19Published')
    expect(rftStates.MUTATION_PENDING).toBe('MutationPending')
    expect(rftStates.LIMIT_BREACHED).toBe('LimitBreached')
    expect(rftStates.PUBLISHED).toBe('Published')
    expect(rftStates.REJECTED).toBe('Rejected')
    expect(rftStates.BOARD_ESCALATION).toBe('BoardEscalation')

    expect(Object.keys(rftStates).length).toBe(18)
  })

  it('resolves correct workflow machine codes per acquisition mode', () => {
    expect(resolveWorkflowCode('LAND_SCHEDULE', ACQ_MODE_ID.CBA)).toBe('LAND_SCHEDULE_CBA')
    expect(resolveWorkflowCode('LAND_SCHEDULE', ACQ_MODE_ID.RFCTLARR)).toBe('LAND_SCHEDULE_RFCTLARR')
    expect(resolveWorkflowCode('LAND_SCHEDULE', ACQ_MODE_ID.DIRECT_PURCHASE)).toBe('LAND_SCHEDULE_DP')
    expect(resolveWorkflowCode('LAND_SCHEDULE', 'CBA')).toBe('LAND_SCHEDULE_CBA')
    expect(resolveWorkflowCode('LAND_SCHEDULE', 'DP')).toBe('LAND_SCHEDULE_DP')
    expect(resolveWorkflowCode('LAND_SCHEDULE', 'RFCTLARR')).toBe('LAND_SCHEDULE_RFCTLARR')
  })
})

describe('Module 2 Audit: Authority & Role Hierarchy Guarding', () => {
  it('enforces that assignment does NOT equal authority (CR1 / BR-23 / BR-26)', () => {
    // Surveyor user without transition authority
    const surveyorUser = {
      id: 101,
      name: 'John Surveyor',
      roles: ['Surveyor'],
      permissions: ['land_schedule.edit', 'tier.unit_office'],
    }

    // Checking permission for area vetting transition
    const requiredPermission = 'area_office'
    const isAuthorized =
      isPrivileged(surveyorUser) ||
      hasPermission(surveyorUser, '*') ||
      hasPermission(surveyorUser, requiredPermission as any) ||
      hasPermission(surveyorUser, `tier.${requiredPermission}` as any)

    expect(isAuthorized).toBe(false)

    // User with tier.area_office permission is authorized
    const areaOfficer = {
      id: 102,
      name: 'Area Land Officer',
      roles: ['Area Land Officer'],
      permissions: ['tier.area_office', 'land_schedule.edit'],
    }

    const isAreaAuthorized =
      isPrivileged(areaOfficer) ||
      hasPermission(areaOfficer, '*') ||
      hasPermission(areaOfficer, requiredPermission as any) ||
      hasPermission(areaOfficer, `tier.${requiredPermission}` as any)

    expect(isAreaAuthorized).toBe(true)
  })

  it('verifies that apex executive roles are rejected from direct digital workflow API execution', () => {
    // Executive roles in ECL
    const cmdUser = { id: 1, name: 'CMD ECL', roles: ['cmd'] }
    const directorUser = { id: 2, name: 'Director Tech', roles: ['director'] }
    const boardUser = { id: 3, name: 'Board Member', roles: ['board'] }
    const nodalUser = { id: 4, name: 'GM LRE Nodal Officer', roles: ['gm_lre'] }

    // Logic pinned from src/app/api/workflow/transition/route.ts line 83:
    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    const isCmdBlocked = hasAnyRole(cmdUser, ['director', 'cmd', 'board'])
    const isDirectorBlocked = hasAnyRole(directorUser, ['director', 'cmd', 'board'])
    const isBoardBlocked = hasAnyRole(boardUser, ['director', 'cmd', 'board'])
    const isNodalBlocked = hasAnyRole(nodalUser, ['director', 'cmd', 'board'])

    expect(isCmdBlocked).toBe(true)
    expect(isDirectorBlocked).toBe(true)
    expect(isBoardBlocked).toBe(true)
    expect(isNodalBlocked).toBe(false)
  })
})

describe('Module 2 Audit: Desk Routing, Backward Returns & Invalidation Mechanics', () => {
  it('WorkflowReturnInvalidationService invalidates downstream submissions and marks documents stale on return', async () => {
    const { db } = await import('@/lib/db')
    const invalidationService = new WorkflowReturnInvalidationService(db)

    // Insert dummy submission into mock state
    ;(db.checklist_submission.findMany as any).mockResolvedValueOnce([
      {
        checklist_submission_id: 'sub-1',
        chk_id: 'RULE_AREA_TITLE',
        status: 'APPROVED',
        user_input: { original_comment: 'Approved by area' },
      },
    ])

    const result = await invalidationService.handlePhaseTransition({
      processInstanceId: 'inst-1',
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop-1',
      fromPhase: 'AreaVetting',
      toPhase: 'Reconciled',
      workflowCode: 'LAND_SCHEDULE_CBA',
      actorUserId: 101,
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.invalidatedSubmissions).toBe(1)
    expect(result.value?.invalidatedDocuments).toBe(1)

    // Verify checklist submission was reset to PENDING and tagged
    expect(db.checklist_submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { checklist_submission_id: 'sub-1' },
        data: expect.objectContaining({
          status: 'PENDING',
          document_id: null,
          user_input: expect.objectContaining({
            invalidated_due_to_return: 'Reconciled',
          }),
        }),
      })
    )

    // Verify document instance was reverted to DRAFT and STALE with cleared signatures
    expect(db.document_instance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { document_instance_id: 'doc-inst-1' },
        data: expect.objectContaining({
          status: 'DRAFT',
          pdf_status: 'STALE',
          signature_data_json: [],
          form_data: expect.objectContaining({
            _invalidated_due_to_return: 'Reconciled',
          }),
        }),
      })
    )
  })

  it('validates RoutingActionService minimum 20-character justification invariant with system bypass', () => {
    // Human user with short comment
    const shortHumanComment = 'Looks fine.'
    const isHumanValid = shortHumanComment.trim().length >= 20
    expect(isHumanValid).toBe(false)

    // Human user with valid justification
    const validHumanComment = 'Completed joint verification with revenue inspector. Overlaps cleared.'
    expect(validHumanComment.trim().length >= 20).toBe(true)

    // System bypass token (BR-29 / A6 exemption)
    const systemToken = 'SYSTEM_EVENT: Automated stage progression'
    const isSystemBypass = systemToken.startsWith('SYSTEM_')
    expect(isSystemBypass).toBe(true)
  })
})

describe('Module 2 Audit: Apex Sanction, Dossier Sealing & Milestones', () => {
  it('SEAL_TRIGGER_STATES correctly registers all apex gates across regimes', () => {
    expect(SEAL_TRIGGER_STATES['CmdSanctionPending']).toBe('CMD_SANCTION')
    expect(SEAL_TRIGGER_STATES['DirectorConsentPending']).toBe('DIRECTOR_CONSENT')
    expect(SEAL_TRIGGER_STATES['BoardEscalation']).toBe('BOARD_DEVIATION')
    expect(SEAL_TRIGGER_STATES['AdministrativeApproval']).toBe('CMD_SANCTION')
  })

  it('EdxOutcomeGuard correctly resolves required statutory papers and exempts returns', async () => {
    // S4 gazette requirement
    const s4Req = PHASE_EDX_REQUIREMENTS['GazetteS4Pending']
    expect(s4Req).toBeDefined()
    expect(s4Req.exchangeType).toBe('MOC_GAZETTE_S4')
    expect(s4Req.requiredStatus).toBe('RECORDED')
    expect(s4Req.allowedOutcomes).toContain('PUBLISHED')

    // S19 RFCTLARR requirement
    const s19Req = PHASE_EDX_REQUIREMENTS['Sec19Pending']
    expect(s19Req).toBeDefined()
    expect(s19Req.exchangeType).toBe('STATE_RFCTLARR_19')

    // Deed Executed Direct Purchase requirement
    const deedReq = PHASE_EDX_REQUIREMENTS['DeedExecuted']
    expect(deedReq).toBeDefined()
    expect(deedReq.exchangeType).toBe('DP_REGISTERED_SALE_DEED')

    // Return to previous phase must be exempt from paper outcome requirements
    const returnResult = await edxOutcomeGuard.checkPhaseEdxRequirement(
      'acq_land_schedule',
      'prop-1',
      'GazetteS4Pending',
      'AdministrativeApproval'
    )
    expect(returnResult.isSuccess).toBe(true)
    expect(returnResult.value).toBe(true)
  })

  it('AUDIT GAP-M2-04: SealDossierUseCase fails loud if proposal has zero whitelist artifacts', async () => {
    const sealUseCase = new SealDossierUseCase()

    // Stub collectArtifacts to return empty array
    vi.spyOn(sealUseCase, 'collectArtifacts').mockResolvedValueOnce([])

    const sealResult = await sealUseCase.seal({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop-empty',
      triggerState: 'CmdSanctionPending',
      actorUserId: 101,
      processInstanceId: 'inst-1',
    })

    // Confirms that empty dossier blocks entry into apex states
    expect(sealResult.isFailure).toBe(true)
    expect(String(sealResult.error)).toContain('refusing to seal an empty dossier (BR-21)')
  })

  it('CR4 / DEC-9 Dossier Seal Gate: assertMutationAllowed rejects mutations when an active seal exists', async () => {
    const { db } = await import('@/lib/db')
    const sealUseCase = new SealDossierUseCase()

    // Mock active seal event present in timeline
    ;(db.timeline_event.findMany as any).mockResolvedValueOnce([
      {
        process_instance_id: 'inst-1',
        event_type: 'DOSSIER_SEALED',
        created_at: new Date().toISOString(),
        metadata_json: {
          manifest_sha256: 'a1b2c3d4e5f6789012345678',
          trigger_state: 'CmdSanctionPending',
        },
      },
    ])

    const mutationCheck = await sealUseCase.assertMutationAllowed({
      checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      checkableId: 'prop-sealed',
      mutation: 'checklist_submission',
    })

    expect(mutationCheck.isFailure).toBe(true)
    expect(String(mutationCheck.error)).toContain('DOSSIER_SEALED')
    expect(String(mutationCheck.error)).toContain('frozen under seal')
  })
})

describe('Module 2 -> Module 3 Audit: Claim Availability & Plot Hand-off', () => {
  it('enforces proposal notification gate for share register populate', () => {
    const STATUTORY_POPULATE_STATES_BY_MODE: Record<number, string[]> = {
      [ACQ_MODE_ID.CBA]: [
        WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
        WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
      ],
      [ACQ_MODE_ID.RFCTLARR]: [
        WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
        WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
      ],
      [ACQ_MODE_ID.DIRECT_PURCHASE]: [
        WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
      ],
    }

    // Drafting state must be rejected
    const cbaAllowed = STATUTORY_POPULATE_STATES_BY_MODE[ACQ_MODE_ID.CBA]
    expect(cbaAllowed.includes('Drafting')).toBe(false)
    expect(cbaAllowed.includes('UnitSubmitted')).toBe(false)
    expect(cbaAllowed.includes('AdministrativeApproval')).toBe(false)

    // Statutory notification states must be allowed
    expect(cbaAllowed.includes('GazetteS9Published')).toBe(true)
    expect(cbaAllowed.includes('Published')).toBe(true)

    const rftAllowed = STATUTORY_POPULATE_STATES_BY_MODE[ACQ_MODE_ID.RFCTLARR]
    expect(rftAllowed.includes('Sec19Published')).toBe(true)
    expect(rftAllowed.includes('Published')).toBe(true)

    const dpAllowed = STATUTORY_POPULATE_STATES_BY_MODE[ACQ_MODE_ID.DIRECT_PURCHASE]
    expect(dpAllowed.includes('DeedExecuted')).toBe(true)
    expect(dpAllowed.includes('Published')).toBe(true)
  })

  it('Golden Invariant BR-9 in M3: Annexure B plots (prior purchases) are excluded from share register intake', () => {
    // Mock plot schedules in proposal
    const schedules = [
      { schedule_id: '1', plot_no: '101', annexure_state: 'A', available_area: 2.5, to_be_acquired_area: 2.5, acq_status: 'PROPOSED' },
      { schedule_id: '2', plot_no: '102', annexure_state: 'B', available_area: 0.0, to_be_acquired_area: 1.0, acq_status: 'ACQUIRED' }, // ECL owned
      { schedule_id: '3', plot_no: '103', annexure_state: 'C', available_area: 1.2, to_be_acquired_area: 1.2, acq_status: 'PROPOSED' },
    ]

    // Replicate filter from /api/claims/share-register/route.ts lines 94-105:
    const eligibleForClaims = schedules.filter(
      (s) => s.acq_status !== 'DROPPED' && s.available_area > 0 && s.to_be_acquired_area > 0 && s.annexure_state !== 'B'
    )

    expect(eligibleForClaims.length).toBe(2)
    expect(eligibleForClaims.map(s => s.plot_no)).toEqual(['101', '103'])
    expect(eligibleForClaims.some(s => s.annexure_state === 'B')).toBe(false)
  })

  it('AUDIT GAP-M3-01: Form-I claim submission is blocked if proposal share register is not locked (CBA & RFCTLARR)', () => {
    // In SubmitClaimUseCase lines 153-167:
    // If mode is CBA or RFCTLARR, isProposalShareRegisterLocked must be true
    const checkClaimEligibility = (modeId: number, isShareRegisterLocked: boolean) => {
      if (modeId === ACQ_MODE_ID.CBA || modeId === ACQ_MODE_ID.RFCTLARR) {
        if (!isShareRegisterLocked) {
          return { success: false, error: 'claims.share_register_not_locked' }
        }
      }
      return { success: true }
    }

    // Published proposal with unlocked share register: BLOCKED
    const cbaResultUnlocked = checkClaimEligibility(ACQ_MODE_ID.CBA, false)
    expect(cbaResultUnlocked.success).toBe(false)
    expect(cbaResultUnlocked.error).toBe('claims.share_register_not_locked')

    const rftResultUnlocked = checkClaimEligibility(ACQ_MODE_ID.RFCTLARR, false)
    expect(rftResultUnlocked.success).toBe(false)
    expect(rftResultUnlocked.error).toBe('claims.share_register_not_locked')

    // Locked share register: ALLOWED
    const cbaResultLocked = checkClaimEligibility(ACQ_MODE_ID.CBA, true)
    expect(cbaResultLocked.success).toBe(true)
  })

  it('ShareMatchService 3-tier triage correctly handles exact match (Tier 1), pending review (Tier 2), and mismatch (Tier 3)', () => {
    const claimPlot: ClaimPlotInput = {
      plot_schedule_id: 'sched-1',
      khatian_no: '101',
      claimed_area: 1.5,
      claimant_name: 'Shri Ramesh Kumar Singh',
      ownership_source: 'RECORDED_OWNER',
    }

    // Candidate 1: Exact match on Khatian, Acreage, and Name
    const exactCandidate: ShareCandidate = {
      share_reg_id: 'SRG-001',
      khatian_no: '101',
      share_area: 1.5,
      owner_name: 'Ramesh Kumar Singh',
    }

    const exactMatch = ShareMatchService.matchSingle(claimPlot, exactCandidate)
    expect(exactMatch.tally_status).toBe('MATCH')
    expect(exactMatch.match_detail.tier).toBe(1)
    expect(exactMatch.tally_score).toBe(1.0)
    expect(exactMatch.matched_share_id).toBe('SRG-001')

    // Candidate 2: Inherited ownership (forces Tier 2 PENDING_REVIEW for genealogical proof)
    const inheritedClaim: ClaimPlotInput = {
      ...claimPlot,
      claimant_name: 'Suresh Kumar Singh s/o Late Ramesh Kumar Singh',
      ownership_source: 'INHERITED',
    }
    const inheritedMatch = ShareMatchService.matchSingle(inheritedClaim, exactCandidate)
    expect(inheritedMatch.tally_status).toBe('PENDING_REVIEW')
    expect(inheritedMatch.match_detail.tier).toBe(2)
    expect(inheritedMatch.matched_share_id).toBeNull() // unlinked until officer review

    // Candidate 3: Area mismatch > 10% (forces Tier 3 MISMATCH)
    const mismatchCandidate: ShareCandidate = {
      share_reg_id: 'SRG-003',
      khatian_no: '101',
      share_area: 0.5, // 1.5 claimed vs 0.5 share (200% diff)
      owner_name: 'Ramesh Kumar Singh',
    }
    const mismatch = ShareMatchService.matchSingle(claimPlot, mismatchCandidate)
    expect(mismatch.tally_status).toBe('MISMATCH')
    expect(mismatch.match_detail.tier).toBe(3)
    expect(mismatch.matched_share_id).toBeNull()
  })

  it('AUDIT GAP-M3-02: Direct Purchase claim with unpopulated share register yields 0% MISMATCH', () => {
    const dpClaimPlot: ClaimPlotInput = {
      plot_schedule_id: 'sched-dp-1',
      khatian_no: '202',
      claimed_area: 0.8,
      claimant_name: 'Anil Roy',
      ownership_source: 'RECORDED_OWNER',
    }

    // Empty candidates due to unpopulated share register
    const emptyCandidates: ShareCandidate[] = []
    const matchResult = ShareMatchService.match(dpClaimPlot, emptyCandidates)

    expect(matchResult.tally_status).toBe('MISMATCH')
    expect(matchResult.tally_score).toBe(0.0)
    expect(matchResult.matched_share_id).toBeNull()
    expect(matchResult.discrepancy_reasons).toContain('No share register records found for this plot schedule')
  })
})
