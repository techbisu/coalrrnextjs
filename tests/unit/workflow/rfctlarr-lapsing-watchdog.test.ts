import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  RfctlarrStatutoryWatchdog,
} from '@/modules/land-acquisition/services/RfctlarrStatutoryWatchdog'
import {
  rfctlarrLapsingSweepJob,
} from '@/core/jobs/handlers/rfctlarrLapsingSweep.job'

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: {
      findMany: vi.fn(),
    },
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn().mockResolvedValue(undefined),
}))

describe('RFCTLARR Section 25 Statutory Lapsing Watchdog (R6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calculates Section 19 deadline exactly 12 calendar months from Section 11 publication', () => {
    const s11Date = new Date('2025-04-15')
    const deadline = RfctlarrStatutoryWatchdog.calculateS19Deadline(s11Date)

    expect(deadline.getFullYear()).toBe(2026)
    expect(deadline.getMonth()).toBe(3) // April
    expect(deadline.getDate()).toBe(15)
  })

  it('returns NOT_APPLICABLE for non-RFCTLARR proposals (e.g. CBA Mode 1, DP Mode 6)', () => {
    const result = RfctlarrStatutoryWatchdog.evaluateProposal({
      proposal_id: 'p-cba-1',
      proposal_no: 'CBA/2026/01',
      acq_mode_id: 1, // Mode 1: CBA
      gazette_s11_dt: new Date('2025-01-01'),
    })

    expect(result.isRfctlarr).toBe(false)
    expect(result.status).toBe('NOT_APPLICABLE')
    expect(result.isLapsed).toBe(false)
  })

  it('returns PENDING_S11 when Section 11 preliminary notification date is missing', () => {
    const result = RfctlarrStatutoryWatchdog.evaluateProposal({
      proposal_id: 'p-rf-1',
      proposal_no: 'RF/2026/01',
      acq_mode_id: 2,
      gazette_s11_dt: null,
    })

    expect(result.isRfctlarr).toBe(true)
    expect(result.status).toBe('PENDING_S11')
    expect(result.isLapsed).toBe(false)
  })

  it('returns DECLARED when Section 19 declaration date is recorded within the window', () => {
    const s11 = new Date('2025-01-01')
    const s19 = new Date('2025-08-01')

    const result = RfctlarrStatutoryWatchdog.evaluateProposal({
      proposal_id: 'p-rf-2',
      proposal_no: 'RF/2026/02',
      acq_mode_id: 2,
      gazette_s11_dt: s11,
      s19_notified_dt: s19,
    })

    expect(result.status).toBe('DECLARED')
    expect(result.isLapsed).toBe(false)
    expect(result.isWarning).toBe(false)
  })

  it('returns ON_TRACK when more than 60 days remain before 12-month statutory deadline', () => {
    const s11 = new Date('2026-01-01')
    const asOf = new Date('2026-06-01') // ~7 months remaining

    const result = RfctlarrStatutoryWatchdog.evaluateProposal(
      {
        proposal_id: 'p-rf-3',
        proposal_no: 'RF/2026/03',
        acq_mode_id: 2,
        gazette_s11_dt: s11,
      },
      asOf
    )

    expect(result.status).toBe('ON_TRACK')
    expect(result.isLapsed).toBe(false)
    expect(result.isWarning).toBe(false)
    expect(result.daysRemaining).toBeGreaterThan(60)
  })

  it('returns WARNING when between 30 and 60 days remain before deadline', () => {
    const s11 = new Date('2025-05-01')
    const asOf = new Date('2026-03-25') // ~37 days remaining

    const result = RfctlarrStatutoryWatchdog.evaluateProposal(
      {
        proposal_id: 'p-rf-4',
        proposal_no: 'RF/2026/04',
        acq_mode_id: 2,
        gazette_s11_dt: s11,
      },
      asOf
    )

    expect(result.status).toBe('WARNING')
    expect(result.isWarning).toBe(true)
    expect(result.isCritical).toBe(false)
    expect(result.isLapsed).toBe(false)
  })

  it('returns CRITICAL when 30 days or less remain before deadline', () => {
    const s11 = new Date('2025-05-01')
    const asOf = new Date('2026-04-20') // ~11 days remaining

    const result = RfctlarrStatutoryWatchdog.evaluateProposal(
      {
        proposal_id: 'p-rf-5',
        proposal_no: 'RF/2026/05',
        acq_mode_id: 2,
        gazette_s11_dt: s11,
      },
      asOf
    )

    expect(result.status).toBe('CRITICAL')
    expect(result.isWarning).toBe(true)
    expect(result.isCritical).toBe(true)
    expect(result.isLapsed).toBe(false)
  })

  it('returns LAPSED and flags statutory lapse when 12 months have passed without Section 19', () => {
    const s11 = new Date('2025-01-01')
    const asOf = new Date('2026-02-01') // 13 months later

    const result = RfctlarrStatutoryWatchdog.evaluateProposal(
      {
        proposal_id: 'p-rf-6',
        proposal_no: 'RF/2026/06',
        acq_mode_id: 2,
        gazette_s11_dt: s11,
      },
      asOf
    )

    expect(result.status).toBe('LAPSED')
    expect(result.isLapsed).toBe(true)
    expect(result.daysRemaining).toBeLessThan(0)
    expect(result.message).toContain('Statutory proceeding has LAPSED under Section 25')
  })

  it('executes background sweep job and dispatches alerts for lapsed and critical proposals', async () => {
    const { db } = await import('@/lib/db')
    const { Audit } = await import('@/core/audit/services/AuditService')
    const { processNotificationEvent } = await import('@/core/jobs/handlers/processNotificationEvent.job')

    const s11Lapsed = new Date('2025-01-01')
    const s11Critical = new Date('2025-12-05')

    vi.mocked(db.acq_proposal.findMany).mockResolvedValueOnce([
      {
        proposal_id: 'prop-lapsed',
        proposal_no: 'RF/LAPSED/01',
        acq_mode_id: 2,
        gazette_s11_dt: s11Lapsed,
        s19_notified_dt: null,
        overall_status: 'IN_PROGRESS',
        area_cd: 'AREA-01',
      } as any,
      {
        proposal_id: 'prop-critical',
        proposal_no: 'RF/CRITICAL/02',
        acq_mode_id: 2,
        gazette_s11_dt: s11Critical,
        s19_notified_dt: null,
        overall_status: 'IN_PROGRESS',
        area_cd: 'AREA-01',
      } as any,
    ])

    const sweepResult = await rfctlarrLapsingSweepJob({
      asOfDate: new Date('2026-11-25'),
    })

    expect(sweepResult.swept_count).toBe(2)
    expect(sweepResult.lapsed_count).toBe(1)
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringContaining('RFCTLARR S25 LAPSE'),
        userId: 'system',
      })
    )
    expect(processNotificationEvent).toHaveBeenCalled()
  })
})
