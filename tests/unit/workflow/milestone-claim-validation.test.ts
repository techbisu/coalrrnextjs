import { describe, it, expect, vi, beforeEach } from 'vitest'
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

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
        state: 'Section4Pending',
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
})
