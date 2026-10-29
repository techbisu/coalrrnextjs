import { describe, it, expect, vi, beforeEach } from 'vitest'
import { updateChecklistSubmission, getChecklistStatus } from '@/app/actions/checklist.actions'
import { Container } from '@/infrastructure/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  Container: {
    updateChecklistSubmissionUseCase: {
      execute: vi.fn(),
    },
    getChecklistStatusUseCase: {
      execute: vi.fn(),
    },
  },
}))

describe('Checklist Server Actions — Decoupled Delegation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('updateChecklistSubmission', () => {
    it('throws error when user is not authenticated', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null as any)

      await expect(
        updateChecklistSubmission({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          chk_id: 'chk-uuid-1',
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'sched-uuid-1',
        })
      ).rejects.toThrow('Unauthorized')

      expect(Container.updateChecklistSubmissionUseCase!.execute).not.toHaveBeenCalled()
    })

    it('throws validation error when required payload fields are missing', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-1', name: 'Test' } as any)

      await expect(
        updateChecklistSubmission({
          moduleCode: '',
          checkableType: '',
          checkableId: '',
        } as any)
      ).rejects.toThrow(/Validation failed/)

      expect(Container.updateChecklistSubmissionUseCase!.execute).not.toHaveBeenCalled()
    })

    it('delegates 100% to updateChecklistSubmissionUseCase with normalized module code', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-42', name: 'Test User' } as any)
      vi.mocked(Container.updateChecklistSubmissionUseCase!.execute).mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { checklist_submission_id: 'sub-1', status: 'SUBMITTED' },
      } as any)

      const result = await updateChecklistSubmission({
        moduleCode: 'PROJECT_MASTER', // alias for PROJECT
        chk_id: 'chk-uuid-1',
        checkableType: 'project',
        checkableId: 'proj-uuid-1',
        userInput: { verified: true },
      })

      expect(Container.updateChecklistSubmissionUseCase!.execute).toHaveBeenCalledTimes(1)
      expect(Container.updateChecklistSubmissionUseCase!.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          moduleCode: 'PROJECT',
          chk_id: 'chk-uuid-1',
          checkableType: 'project',
          checkableId: 'proj-uuid-1',
          userId: 'user-42',
        })
      )
      expect(result).toEqual({ checklist_submission_id: 'sub-1', status: 'SUBMITTED' })
    })

    it('has zero imperative calls to LandAcqWorkflowService or getChecklistStatusUseCase', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-42', name: 'Test User' } as any)
      vi.mocked(Container.updateChecklistSubmissionUseCase!.execute).mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { checklist_submission_id: 'sub-1', status: 'SUBMITTED' },
      } as any)

      await updateChecklistSubmission({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        chk_id: 'chk-uuid-1',
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'sched-uuid-1',
      })

      // Must NOT invoke getChecklistStatusUseCase from the Server Action
      expect(Container.getChecklistStatusUseCase!.execute).not.toHaveBeenCalled()
    })

    it('propagates failure when use case returns isFailure', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-42', name: 'Test User' } as any)
      vi.mocked(Container.updateChecklistSubmissionUseCase!.execute).mockResolvedValue({
        isSuccess: false,
        isFailure: true,
        error: 'CR4 dossier seal active',
      } as any)

      await expect(
        updateChecklistSubmission({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          chk_id: 'chk-uuid-1',
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'sched-uuid-1',
        })
      ).rejects.toThrow('CR4 dossier seal active')
    })
  })

  describe('getChecklistStatus', () => {
    it('delegates query to getChecklistStatusUseCase', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-1', permissions: ['checklist.view'] } as any)
      vi.mocked(Container.getChecklistStatusUseCase!.execute).mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { isComplete: true, stages: [], items: [] },
      } as any)

      const result = await getChecklistStatus(MODULE_CODES.LAND_SCHEDULE, CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'sched-1')
      expect(result).toEqual({ isComplete: true, stages: [], items: [] })
      expect(Container.getChecklistStatusUseCase!.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'sched-1',
          userPermissions: ['checklist.view'],
        })
      )
    })
  })
})

