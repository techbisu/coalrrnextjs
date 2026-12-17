import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SatelliteFreezeService } from '@/modules/land-acquisition/services/SatelliteFreezeService'
import { db } from '@/lib/db'
import crypto from 'crypto'

vi.mock('@/lib/db', () => ({
  db: {
    plot_schedule: {
      findMany: vi.fn(),
    },
    satellite_freeze: {
      upsert: vi.fn(),
    },
    acq_proposal: {
      update: vi.fn(),
    },
    process_instance: {
      findFirst: vi.fn(),
    },
    process: {
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: {
    recordEvent: vi.fn().mockResolvedValue({ isSuccess: true }),
  },
}))

describe('SatelliteFreezeService', () => {
  let service: SatelliteFreezeService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new SatelliteFreezeService()
  })

  it('generates a deterministic SHA-256 hash from plot attributes and saves to satellite_freeze', async () => {
    const mockPlots = [
      { plot_no: '101', mouza_lgd: '12345', to_be_acquired_area: '4.5000' },
      { plot_no: '102', mouza_lgd: '12345', to_be_acquired_area: '2.1000' },
    ]
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue(mockPlots as any)
    vi.mocked(db.satellite_freeze.upsert).mockResolvedValue({} as any)
    vi.mocked(db.acq_proposal.update).mockResolvedValue({} as any)
    vi.mocked(db.process.findFirst).mockResolvedValue({ id: 'pi-1', current_phase: 'GazetteS9Published' } as any)

    const expectedPayload = JSON.stringify([
      { plot_no: '101', mouza_lgd: '12345', to_be_acquired_area: '4.5000' },
      { plot_no: '102', mouza_lgd: '12345', to_be_acquired_area: '2.1000' },
    ])
    const expectedHash = crypto.createHash('sha256').update(expectedPayload).digest('hex')

    const result = await service.captureFreezeSnapshot('prop-123', 'CBA_SEC_9', 'user-42')

    expect(result.isSuccess).toBe(true)
    expect(result.value?.hash).toBe(expectedHash)
    expect(result.value?.plotsCount).toBe(2)

    expect(db.satellite_freeze.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          proposal_id_trigger_event: {
            proposal_id: 'prop-123',
            trigger_event: 'S9_NOTIFIED',
          },
        },
        create: expect.objectContaining({
          proposal_id: 'prop-123',
          trigger_event: 'S9_NOTIFIED',
          imagery_hash: expectedHash,
          created_by: 'user-42',
        }),
      })
    )

    expect(db.acq_proposal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { proposal_id: 'prop-123' },
        data: { freeze_dt: expect.any(Date) },
      })
    )
  })

  it('handles proposals with zero plots gracefully and generates a deterministic hash for empty array', async () => {
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([])
    vi.mocked(db.satellite_freeze.upsert).mockResolvedValue({} as any)
    vi.mocked(db.acq_proposal.update).mockResolvedValue({} as any)
    vi.mocked(db.process.findFirst).mockResolvedValue(null)

    const expectedHash = crypto.createHash('sha256').update('[]').digest('hex')

    const result = await service.captureFreezeSnapshot('prop-empty', 'CBA_SEC_9', 'system')

    expect(result.isSuccess).toBe(true)
    expect(result.value?.hash).toBe(expectedHash)
    expect(result.value?.plotsCount).toBe(0)
    expect(db.satellite_freeze.upsert).toHaveBeenCalled()
  })

  it('recovers gracefully from legacy chk_sf_event constraint errors by falling back to CBA_SEC_9', async () => {
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([])
    vi.mocked(db.acq_proposal.update).mockResolvedValue({} as any)
    vi.mocked(db.process.findFirst).mockResolvedValue(null)

    vi.mocked(db.satellite_freeze.upsert)
      .mockRejectedValueOnce(new Error('violates check constraint chk_sf_event'))
      .mockResolvedValueOnce({} as any)

    const result = await service.captureFreezeSnapshot('prop-1', 'UNRECOGNIZED_EVENT', 'system')

    expect(result.isSuccess).toBe(true)
    expect(db.satellite_freeze.upsert).toHaveBeenCalledTimes(2)
    expect(db.satellite_freeze.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          proposal_id_trigger_event: {
            proposal_id: 'prop-1',
            trigger_event: 'S9_NOTIFIED',
          },
        },
      })
    )
  })
})
