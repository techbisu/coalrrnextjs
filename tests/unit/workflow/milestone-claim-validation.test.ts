import { describe, it, expect, vi, beforeEach } from 'vitest'
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { proposalMilestoneProgressionService } from '@/core/workflow/services/ProposalMilestoneProgressionService'

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
    },
    manual_milestone: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    milestone_definition: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    file_attachment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/workflow/services/ProposalMilestoneProgressionService', () => ({
  proposalMilestoneProgressionService: {
    handleMilestoneCompleted: vi.fn().mockResolvedValue({ isSuccess: true, value: { progressed: false } }),
  },
}))

vi.mock('@/core/workflow/services/WorkflowReactionService', () => ({
  workflowReactionService: {
    handleEvent: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('Milestone Workflow Claim Validation (BR-30 Desk Exclusivity)', () => {
  const entityType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
  const entityId = 'prop-claim-test-123'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('validateWorkflowClaim', () => {
    it('allows system background jobs to bypass claim checks', async () => {
      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        'system'
      )
      expect(res.isSuccess).toBe(true)
      expect(vi.mocked((db as any).process.findFirst)).not.toHaveBeenCalled()
    })

    it('allows privileged admin users to bypass claim checks', async () => {
      const privilegedUser = { id: 99, roles: ['Admin'], permissions: ['*'] }
      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        99,
        privilegedUser
      )
      expect(res.isSuccess).toBe(true)
      expect(vi.mocked((db as any).process.findFirst)).not.toHaveBeenCalled()
    })

    it('allows milestone modification when entity has no workflow process', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue(null)

      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )
      expect(res.isSuccess).toBe(true)
    })

    it('blocks milestone modification when process is in terminal state', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Published',
        is_terminal: true,
        claimed_by: 42,
      })

      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )
      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('terminal state')
    })

    it('blocks milestone modification when process is unclaimed', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: null,
      })

      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )
      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('not claimed')
      expect(res.error).toContain('claim the workflow to your desk')
    })

    it('blocks milestone modification when process is claimed by another officer', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: 101,
      })

      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )
      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('claimed by Officer #101')
      expect(res.error).toContain('Only the claimant can add, edit, or delete milestones')
    })

    it('allows milestone modification when process is claimed by the current officer', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: 42,
      })

      const res = await manualMilestoneService.validateWorkflowClaim(
        entityType,
        entityId,
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )
      expect(res.isSuccess).toBe(true)
    })
  })

  describe('Integration with recordMilestone, updateMilestone, and deleteMilestone', () => {
    it('blocks recordMilestone if non-claimant attempts to add a milestone', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: 77,
      })

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SEC_4_NOTIFIED',
          authority: 'Ministry of Coal',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('claimed by Officer #77')
      expect(vi.mocked((db as any).manual_milestone.create)).not.toHaveBeenCalled()
    })

    it('allows recordMilestone if claiming officer adds a milestone', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'GazetteS4Pending',
        is_terminal: false,
        claimed_by: 42,
      })
      vi.mocked((db as any).milestone_definition.findFirst).mockResolvedValue({
        id: 'def-1',
        milestone_code: 'SEC_4_NOTIFIED',
        name: 'Section 4 Notification',
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
      })
      vi.mocked((db as any).manual_milestone.findFirst).mockResolvedValue(null)
      vi.mocked((db as any).manual_milestone.create).mockResolvedValue({
        id: 'ms-123',
        milestone_type: 'SEC_4_NOTIFIED',
      })

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SEC_4_NOTIFIED',
          authority: 'Ministry of Coal',
          proof_document_id: 'doc-s4-proof',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(true)
      expect(vi.mocked((db as any).manual_milestone.create)).toHaveBeenCalled()
    })

    it('blocks updateMilestone if process is claimed by another officer', async () => {
      vi.mocked((db as any).manual_milestone.findUnique).mockResolvedValue({
        id: 'ms-123',
        entity_type: entityType,
        entity_id: entityId,
        milestone_type: 'SEC_4_NOTIFIED',
      })
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: 999,
      })

      const res = await manualMilestoneService.updateMilestone(
        entityId,
        'ms-123',
        {
          reference_no: 'REF-NEW-123',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('claimed by Officer #999')
      expect(vi.mocked((db as any).manual_milestone.update)).not.toHaveBeenCalled()
    })

    it('blocks deleteMilestone if process is unclaimed', async () => {
      vi.mocked((db as any).manual_milestone.findUnique).mockResolvedValue({
        id: 'ms-123',
        entity_type: entityType,
        entity_id: entityId,
        milestone_type: 'SEC_4_NOTIFIED',
      })
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: null,
      })

      const res = await manualMilestoneService.deleteMilestone(
        entityId,
        'ms-123',
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('not claimed')
      expect(vi.mocked((db as any).manual_milestone.delete)).not.toHaveBeenCalled()
    })

    it('allows deleteMilestone if user is the claimant', async () => {
      vi.mocked((db as any).manual_milestone.findUnique).mockResolvedValue({
        id: 'ms-123',
        entity_type: entityType,
        entity_id: entityId,
        milestone_type: 'SEC_4_NOTIFIED',
      })
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-1',
        state: 'Section4Pending',
        is_terminal: false,
        claimed_by: 42,
      })
      vi.mocked((db as any).manual_milestone.delete).mockResolvedValue({ id: 'ms-123' })

      const res = await manualMilestoneService.deleteMilestone(
        entityId,
        'ms-123',
        42,
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(true)
      expect(vi.mocked((db as any).manual_milestone.delete)).toHaveBeenCalled()
    })
  })

  describe('D9, D10, D11, D12, D13: ManualMilestoneService Hardening', () => {
    it('D9: scopes milestone_definition lookup by module_code in recordMilestone', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-d9',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'GazetteS4Pending',
        is_terminal: false,
        claimed_by: 42,
      })
      vi.mocked((db as any).milestone_definition.findFirst).mockResolvedValue({
        id: 'def-1',
        milestone_code: 'SEC_4_NOTIFIED',
        name: 'Section 4 Notification',
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
      })
      vi.mocked((db as any).manual_milestone.findFirst).mockResolvedValue(null)
      vi.mocked((db as any).manual_milestone.create).mockResolvedValue({
        id: 'ms-d9',
        milestone_type: 'SEC_4_NOTIFIED',
      })

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SEC_4_NOTIFIED',
          authority: 'Ministry of Coal',
          proof_document_id: 'doc-d9',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(true)
      expect(vi.mocked((db as any).milestone_definition.findFirst)).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            milestone_code: 'SEC_4_NOTIFIED',
            module_code: MODULE_CODES.LAND_SCHEDULE,
            is_active: true,
          }),
        })
      )
    })

    it('D10: rejects recordMilestone when process state does not match edge from state', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-d10',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'DRAFTING',
        is_terminal: false,
        claimed_by: 42,
      })

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SECTION_4_NOTIFICATION',
          authority: 'Ministry of Coal',
          proof_document_id: 'doc-d10',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('INVALID_WORKFLOW_STATE')
      expect(vi.mocked((db as any).manual_milestone.create)).not.toHaveBeenCalled()
    })

    it('D11: requires non-empty proof_document_id for statutory SEC_* and DEED_* milestones', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-d11',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'GAZETTE_S4_PENDING',
        is_terminal: false,
        claimed_by: 42,
      })

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SEC_4_NOTIFIED',
          authority: 'Ministry of Coal',
          proof_document_id: '   ',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('PROOF_DOCUMENT_REQUIRED')
      expect(vi.mocked((db as any).manual_milestone.create)).not.toHaveBeenCalled()
    })

    it('D12: fails closed when db.process repository is unavailable', async () => {
      const originalFindFirst = (db as any).process.findFirst
      ;(db as any).process.findFirst = undefined
      try {
        const res = await manualMilestoneService.validateWorkflowClaim(
          entityType,
          entityId,
          42,
          { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
        )
        expect(res.isSuccess).toBe(false)
        expect(res.error).toContain('Process repository unavailable')
      } finally {
        ;(db as any).process.findFirst = originalFindFirst
      }
    })

    it('D13: fails and reverts milestone creation when auto-progression fails', async () => {
      vi.mocked((db as any).process.findFirst).mockResolvedValue({
        id: 'proc-d13',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'GazetteS4Pending',
        is_terminal: false,
        claimed_by: 42,
      })
      vi.mocked((db as any).milestone_definition.findFirst).mockResolvedValue({
        id: 'def-1',
        milestone_code: 'SEC_4_NOTIFIED',
        name: 'Section 4 Notification',
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
      })
      vi.mocked((db as any).manual_milestone.findFirst).mockResolvedValue(null)
      vi.mocked((db as any).manual_milestone.create).mockResolvedValue({
        id: 'ms-d13',
        milestone_type: 'SEC_4_NOTIFIED',
      })
      vi.mocked(proposalMilestoneProgressionService.handleMilestoneCompleted).mockResolvedValueOnce({
        isSuccess: false,
        isFailure: true,
        error: 'GUARD_FAILED: missing permission',
      } as any)

      const res = await manualMilestoneService.recordMilestone(
        {
          entity_type: entityType,
          entity_id: entityId,
          milestone_type: 'SEC_4_NOTIFIED',
          authority: 'Ministry of Coal',
          proof_document_id: 'doc-d13',
          user_id: '42',
        },
        { id: 42, roles: ['Surveyor'], permissions: ['proposal.edit'] }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('GUARD_FAILED')
      expect(vi.mocked((db as any).manual_milestone.delete)).toHaveBeenCalledWith({
        where: { id: 'ms-d13' },
      })
    })
  })
})
