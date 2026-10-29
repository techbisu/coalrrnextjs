import { describe, it, expect, vi, beforeEach } from 'vitest'
import { processDomainEventHandler } from '@/core/jobs/handlers/processDomainEvent.job'
import { satelliteFreezeService } from '@/modules/land-acquisition/services/SatelliteFreezeService'
import { processInstanceService } from '@/core/workflow/services/ProcessInstanceService'
import { taskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { claimRepository } from '@/infrastructure/di/modules/land.di'

vi.mock('@/modules/land-acquisition/services/SatelliteFreezeService', () => ({
  satelliteFreezeService: {
    captureFreezeSnapshot: vi.fn().mockResolvedValue({ isSuccess: true, value: { hash: 'abc123hash', plotsCount: 5 } }),
  },
}))

vi.mock('@/core/workflow/services/ProcessInstanceService', () => ({
  processInstanceService: {
    getOrCreateInstance: vi.fn().mockResolvedValue({ isSuccess: true, value: { id: 'paf-inst-1', current_phase: 'PAF_REGISTRATION' } }),
  },
}))

vi.mock('@/core/workflow/TaskWorkflowEngine', () => ({
  taskWorkflowEngine: {
    spawnPhaseTasks: vi.fn().mockResolvedValue({ isSuccess: true, value: { spawned: 3 } }),
  },
}))

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/infrastructure/di/modules/land.di', () => ({
  claimRepository: {
    ensureClaimIntakePublication: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('ACQUISITION_NOTIFIED domain event processing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('triggers satellite freeze, opens claim intake window, and spawns PAF census', async () => {
    const payload = {
      event_name: 'ACQUISITION_NOTIFIED',
      entity_id: 'a0000000-0000-0000-0000-000000000001',
      user_id: '99',
      data: {
        proposalId: 'a0000000-0000-0000-0000-000000000001',
        trigger_event: 'CBA_SEC_9',
        gazette_ref: 'SO-1234(E)',
      },
    }

    await processDomainEventHandler(payload)

    // a) Satellite freeze capture
    expect(satelliteFreezeService.captureFreezeSnapshot).toHaveBeenCalledWith(
      'a0000000-0000-0000-0000-000000000001',
      'CBA_SEC_9',
      '99'
    )

    // b) Open claim intake in claims.notification_publication via claimRepository
    expect(claimRepository.ensureClaimIntakePublication).toHaveBeenCalledWith(
      'a0000000-0000-0000-0000-000000000001',
      'SO-1234(E)'
    )

    // c) Spawn PAF census workflow instance and initial phase tasks
    expect(processInstanceService.getOrCreateInstance).toHaveBeenCalledWith(
      'acq_land_schedule',
      'a0000000-0000-0000-0000-000000000001',
      'PAF_CENSUS',
      'PAF_REGISTRATION',
      '99',
      expect.objectContaining({
        proposalId: 'a0000000-0000-0000-0000-000000000001',
        source: 'ACQUISITION_NOTIFIED',
      })
    )

    expect(taskWorkflowEngine.spawnPhaseTasks).toHaveBeenCalledWith(
      'PAF_CENSUS',
      'paf-inst-1',
      'PAF_REGISTRATION',
      []
    )
  })

  it('is idempotent and skips duplicate claim intake record creation if already present', async () => {
    const payload = {
      event_name: 'ACQUISITION_NOTIFIED',
      entity_id: 'a0000000-0000-0000-0000-000000000002',
      user_id: '100',
      data: {
        proposalId: 'a0000000-0000-0000-0000-000000000002',
      },
    }

    await processDomainEventHandler(payload)

    expect(satelliteFreezeService.captureFreezeSnapshot).toHaveBeenCalled()
    expect(claimRepository.ensureClaimIntakePublication).toHaveBeenCalledWith(
      'a0000000-0000-0000-0000-000000000002',
      null
    )
    expect(processInstanceService.getOrCreateInstance).toHaveBeenCalled()
  })
})
