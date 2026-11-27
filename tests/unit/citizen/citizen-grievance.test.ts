import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SubmitGrievanceUseCase } from '@/application/use-cases/citizen/grievance/SubmitGrievanceUseCase'
import { GetCitizenGrievancesUseCase } from '@/application/use-cases/citizen/grievance/GetCitizenGrievancesUseCase'
import { WithdrawGrievanceUseCase } from '@/application/use-cases/citizen/grievance/WithdrawGrievanceUseCase'
import { IGrievanceRepository, GrievanceEntity } from '@/modules/citizen/interfaces/IGrievanceRepository'
import { grievanceEscalationSweepJob } from '@/core/jobs/handlers/grievanceEscalationSweep.job'
import { unclaimedShareSweepJob } from '@/core/jobs/handlers/unclaimedShareSweep.job'
import { db } from '@/lib/db'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(true),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(true),
  },
}))

describe('Citizen Grievance Redressal Subsystem & Sweep Jobs', () => {
  let mockGrievances: GrievanceEntity[] = []

  const mockRepo: IGrievanceRepository = {
    findById: vi.fn(async (id: string) => mockGrievances.find((g) => g.id === id) || null),
    findByCode: vi.fn(async (code: string) => mockGrievances.find((g) => g.grievance_code === code) || null),
    findByCitizenId: vi.fn(async (citizenId: string) =>
      mockGrievances.filter(
        (g) => g.complainant_citizen_id === citizenId || g.entry_by === citizenId
      )
    ),
    create: vi.fn(async (data: any) => {
      const entity: GrievanceEntity = {
        ...data,
        capa_status: data.capa_status || 'OPEN',
        entry_ts: new Date(),
        updt_ts: new Date(),
      }
      mockGrievances.push(entity)
      return entity
    }),
    updateStatus: vi.fn(async (id: string, status: string, details?: any) => {
      const idx = mockGrievances.findIndex((g) => g.id === id)
      if (idx === -1) throw new Error('Not found')
      mockGrievances[idx] = {
        ...mockGrievances[idx],
        capa_status: status,
        resolution_type: details?.resolution_type,
        resolution_note: details?.resolution_note,
        resolved_at: details?.resolved_at,
        resolved_by: details?.resolved_by,
        updt_by: details?.updt_by,
      }
      return mockGrievances[idx]
    }),
    findOpenOverdue: vi.fn(async (slaCutoff: Date) =>
      mockGrievances.filter((g) => g.capa_status === 'OPEN' && g.sla_due_at <= slaCutoff)
    ),
    allocateCode: vi.fn(async () => `GRV-2026-${String(mockGrievances.length + 1).padStart(5, '0')}`),
  }

  beforeEach(() => {
    mockGrievances = []
    vi.clearAllMocks()
  })

  describe('SubmitGrievanceUseCase', () => {
    it('successfully files grievance with deterministic code and 30-day SLA', async () => {
      const useCase = new SubmitGrievanceUseCase(mockRepo)
      const res = await useCase.execute(
        {
          grounds: 'BOUNDARY_DISPUTE',
          tier: 'COLLIERY',
          claim_id: 'claim-123',
          description: 'Boundary demarcations overlap with neighboring survey plot.',
        },
        {
          citizenId: 'cit-001',
          citizenName: 'Ramesh Kumar',
        }
      )

      expect(res.isSuccess).toBe(true)
      const val = res.value!
      expect(val.grievance_code).toMatch(/^GRV-2026-\d{5}$/)
      expect(val.capa_status).toBe('OPEN')
      expect(val.complainant_citizen_id).toBe('cit-001')
      expect(val.sla_due_at.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000)
    })

    it('fails if citizenId is missing', async () => {
      const useCase = new SubmitGrievanceUseCase(mockRepo)
      const res = await useCase.execute(
        {
          grounds: 'SHARE_TITLE_DISPUTE',
          tier: 'AREA',
          description: 'Dispute regarding RoR title share fraction.',
        },
        {
          citizenId: '',
          citizenName: 'Unknown',
        }
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('Citizen identity required')
    })
  })

  describe('GetCitizenGrievancesUseCase', () => {
    it('retrieves grievances belonging to the authenticated citizen', async () => {
      mockGrievances.push({
        id: 'g-1',
        grievance_code: 'GRV-2026-00001',
        complainant_citizen_id: 'cit-001',
        complainant_name: 'Ramesh Kumar',
        description: 'Test 1',
        sla_due_at: new Date(),
        capa_status: 'OPEN',
        entry_by: 'cit-001',
      })
      mockGrievances.push({
        id: 'g-2',
        grievance_code: 'GRV-2026-00002',
        complainant_citizen_id: 'cit-002',
        complainant_name: 'Other Person',
        description: 'Test 2',
        sla_due_at: new Date(),
        capa_status: 'OPEN',
        entry_by: 'cit-002',
      })

      const useCase = new GetCitizenGrievancesUseCase(mockRepo)
      const res = await useCase.execute('cit-001')

      expect(res.isSuccess).toBe(true)
      expect(res.value!.length).toBe(1)
      expect(res.value![0].id).toBe('g-1')
    })
  })

  describe('WithdrawGrievanceUseCase', () => {
    it('allows citizen to withdraw their open grievance', async () => {
      mockGrievances.push({
        id: 'g-1',
        grievance_code: 'GRV-2026-00001',
        complainant_citizen_id: 'cit-001',
        complainant_name: 'Ramesh Kumar',
        description: 'Need to withdraw',
        sla_due_at: new Date(),
        capa_status: 'OPEN',
        entry_by: 'cit-001',
      })

      const useCase = new WithdrawGrievanceUseCase(mockRepo)
      const res = await useCase.execute('g-1', 'cit-001', 'Settled mutually')

      expect(res.isSuccess).toBe(true)
      expect(res.value!.capa_status).toBe('WITHDRAWN')
      expect(res.value!.resolution_note).toContain('Settled mutually')
    })

    it('forbids withdrawing other citizens grievance', async () => {
      mockGrievances.push({
        id: 'g-1',
        grievance_code: 'GRV-2026-00001',
        complainant_citizen_id: 'cit-001',
        complainant_name: 'Ramesh Kumar',
        description: 'Protected',
        sla_due_at: new Date(),
        capa_status: 'OPEN',
        entry_by: 'cit-001',
      })

      const useCase = new WithdrawGrievanceUseCase(mockRepo)
      const res = await useCase.execute('g-1', 'cit-999')

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('Unauthorized to withdraw')
    })
  })

  describe('Background Sweep Jobs', () => {
    it('grievanceEscalationSweepJob escalates overdue OPEN grievances', async () => {
      const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
      const mockOverdue = [
        {
          id: 'grv-overdue-1',
          grievance_code: 'GRV-2026-00010',
          complainant_name: 'Ajay Sharma',
          sla_due_at: pastDate,
        },
      ]

      vi.spyOn(db.grievance, 'findMany').mockResolvedValue(mockOverdue as any)
      const updateSpy = vi.spyOn(db.grievance, 'update').mockResolvedValue({} as any)

      const result = await grievanceEscalationSweepJob()
      expect(result.escalated_count).toBe(1)
      expect(result.grievance_codes).toContain('GRV-2026-00010')
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'grv-overdue-1' },
          data: expect.objectContaining({ capa_status: 'ESCALATED' }),
        })
      )
    })

    it('unclaimedShareSweepJob routes expired unclaimed shares to State Escrow', async () => {
      const mockExpiredShares = [
        {
          share_reg_id: 'share-1',
          proposal_id: 'prop-1',
          plot_id: BigInt(101),
          khatian_share: { share_acres: 1.5 },
        },
      ]

      vi.spyOn(db.share_register, 'findMany').mockResolvedValue(mockExpiredShares as any)
      const updateShareSpy = vi.spyOn(db.share_register, 'update').mockResolvedValue({} as any)

      const result = await unclaimedShareSweepJob()
      expect(result.swept_count).toBe(1)
      expect(result.total_acres).toBe(1.5)
      expect(result.share_reg_ids).toContain('share-1')
      expect(updateShareSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { share_reg_id: 'share-1' },
          data: expect.objectContaining({ share_status: 'ESCROW_TRIBUNAL' }),
        })
      )
    })
  })
})
