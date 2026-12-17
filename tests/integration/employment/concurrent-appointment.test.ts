import { nowEpoch } from '@/shared/utils/epoch';
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AppointNomineeUseCase } from '@/application/use-cases/employment/AppointNomineeUseCase'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'

// ─── Module Mocks ─────────────────────────────────────────────────────────────

vi.mock('@/lib/db', () => ({
  db: {
    $queryRawUnsafe: vi.fn(),
    application: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    workflow_freeze: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    entitlement_ledger: {
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    project: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue(undefined),
    dispatchTenant: vi.fn().mockResolvedValue(undefined),
    dispatchSystem: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('M10 Employment Appointment: Concurrency & Fail-Closed Gate Tests', () => {
  let appointUseCase: AppointNomineeUseCase
  let gatesUseCase: CheckApplicationGatesUseCase
  let mockTxManager: any
  let mockSpine: any
  let mockEmploymentRepo: any

  beforeEach(() => {
    vi.clearAllMocks()
    mockTxManager = {
      runInTransaction: vi.fn(async (fn: any) => fn(db)),
    }
    mockSpine = {
      getProcessByEntity: vi.fn(async (_entityType: string, entityId: string) =>
        Ok({ id: entityId })
      ),
      createProcess: vi.fn(async (params: any) => Ok({ id: params.entityId })),
      route: vi.fn(async (params: any, tx: any) => {
        const rows = await tx.$queryRawUnsafe(
          'SELECT * FROM employment.appoint_nominee($1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::varchar)',
          params.processId,
          String(params.actorId),
          params.meta?.post_title,
          params.meta?.unit_cd,
          params.meta?.joining_date
        )
        const row = rows?.[0]
        if (!row?.success) {
          return Fail(row?.error_message || 'ENT_QUOTA_EXHAUSTED')
        }
        return Ok({
          id: 'act-1',
          processId: params.processId,
          action: params.action,
          fromState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          toState: EMPLOYMENT_STATES.APPOINTED,
          actorId: params.actorId,
          justification: params.justification,
          meta: { job_serial_code: row.out_serial_code },
          createdAt: new Date(),
        })
      }),
    }
    mockEmploymentRepo = {}
    appointUseCase = new AppointNomineeUseCase(
      mockTxManager,
      mockSpine,
      mockEmploymentRepo,
      jobDispatcher as any
    )
    gatesUseCase = new CheckApplicationGatesUseCase()
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. CONCURRENT APPOINTMENT RACE (Quota = 1)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Race Condition: Concurrent Appointment Calls with Quota = 1', () => {
    it('allows exactly ONE appointment to succeed and rejects the concurrent call with ENT_QUOTA_EXHAUSTED', async () => {
      let quotaRemaining = 1
      let serialCounter = 0
      const appointedSerials = new Map<string, { serialNo: number; serialCode: string }>()

      ;(vi.mocked(db.application.findUnique) as any).mockImplementation(async ({ where }: any) => {
        const appId = where?.application_id
        const appointed = appointedSerials.get(appId)
        if (appointed) {
          return {
            application_id: appId,
            state: EMPLOYMENT_STATES.APPOINTED,
            job_serial_no: appointed.serialNo,
            job_serial_code: appointed.serialCode,
          }
        }
        return {
          application_id: appId,
          state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          job_serial_no: null,
          job_serial_code: null,
        }
      })

      // Simulate postgres row-lock and atomic procedure execution
      ;(vi.mocked(db.$queryRawUnsafe) as any).mockImplementation(async (sql: string, ...params: any[]) => {
        if (sql.includes('appoint_nominee')) {
          // Atomic lock simulation: check remaining quota
          if (quotaRemaining >= 1) {
            quotaRemaining -= 1
            serialCounter += 1
            const serialCode = `JOB/PROJ-ECL-01/${String(serialCounter).padStart(4, '0')}`
            const appId = params[0]
            appointedSerials.set(appId, { serialNo: serialCounter, serialCode })
            return [
              {
                success: true,
                out_serial_code: serialCode,
                error_code: null,
                error_message: null,
              },
            ]
          } else {
            return [
              {
                success: false,
                out_serial_code: null,
                error_code: 'ENT_QUOTA_EXHAUSTED',
                error_message: 'ENT_QUOTA_EXHAUSTED: Quota exhausted (sanctioned=10, consumed=10)',
              },
            ]
          }
        }
        return []
      })

      const app1Payload = {
        application_id: '11111111-1111-4111-8111-111111111111',
        actor: 'officer-hr@ecl.gov.in',
        post_title: 'Mining Sirdar',
        unit_cd: 'UNIT-01',
        joining_date: '2026-10-01',
      }

      const app2Payload = {
        application_id: '22222222-2222-4222-8222-222222222222',
        actor: 'officer-hr@ecl.gov.in',
        post_title: 'Overman',
        unit_cd: 'UNIT-01',
        joining_date: '2026-10-01',
      }

      // Fire parallel appointment requests concurrently
      const [res1, res2] = await Promise.all([
        appointUseCase.execute(app1Payload),
        appointUseCase.execute(app2Payload),
      ])

      const successes = [res1, res2].filter((r) => r.isSuccess)
      const failures = [res1, res2].filter((r) => r.isFailure)

      // Exactly 1 must succeed and exactly 1 must fail
      expect(successes).toHaveLength(1)
      expect(failures).toHaveLength(1)

      expect(successes[0].value!.job_serial_code).toBe('JOB/PROJ-ECL-01/0001')
      expect(String(failures[0].error)).toContain('ENT_QUOTA_EXHAUSTED')
      expect(jobDispatcher.dispatchSystem).toHaveBeenCalledTimes(1)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. FAIL-CLOSED GATE TESTS
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Gate 5: Female Nominee Counselling (Form-XXIII)', () => {
    it('fails closed when nominee is female and female_counselling_data is NULL', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'f-app-01',
        application_code: 'EMP/PROJ-01/0001',
        project_id: 'PROJ-01',
        nominee_pan_hash: 'PANHASH1234567890',
        nominee_name: 'Anita Devi',
        nominee_gender: 'F',
        state: 'WEBSITE_PUBLICATION',
        female_counselling_data: null,
        nominee_pool: {
          pooled_acreage: '2.5000' as any,
          status: 'THRESHOLD_MET',
          nominee_pool_contribution: [{ id: 'c1', status: 'ACTIVE' }],
        },
      } as any)

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([])
      vi.mocked(db.entitlement_ledger.findFirst).mockResolvedValue(null)
      vi.mocked(db.entitlement_ledger.count).mockResolvedValue(2)
      vi.mocked(db.project.findUnique).mockResolvedValue({ total_emp_sanctioned: 10 } as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const result = await gatesUseCase.execute('f-app-01')
      expect(result.isSuccess).toBe(true)

      const gate5 = result.value!.gates.find((g) => g.code === 'GATE_5_FEMALE_COUNSELLING')
      expect(gate5).toBeDefined()
      expect(gate5?.status).toBe('FAILED')
      expect(gate5?.message).toContain('Form-XXIII counseling')
      expect(result.value!.can_appoint).toBe(false)
      expect(result.value!.all_gates_passed).toBe(false)
    })

    it('passes Gate 5 when nominee is female and female_counselling_data is present', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'f-app-02',
        application_code: 'EMP/PROJ-01/0002',
        project_id: 'PROJ-01',
        nominee_pan_hash: 'PANHASH1234567890',
        nominee_name: 'Anita Devi',
        nominee_gender: 'F',
        state: 'WEBSITE_PUBLICATION',
        female_counselling_data: {
          counselled_by: 'Welfare Officer',
          counselling_ts: 1726000000,
          form_xxiii_signed: true,
        },
        nominee_pool: {
          pooled_acreage: '2.5000' as any,
          status: 'THRESHOLD_MET',
          nominee_pool_contribution: [{ id: 'c1', status: 'ACTIVE' }],
        },
      } as any)

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([])
      vi.mocked(db.entitlement_ledger.findFirst).mockResolvedValue(null)
      vi.mocked(db.entitlement_ledger.count).mockResolvedValue(2)
      vi.mocked(db.project.findUnique).mockResolvedValue({ total_emp_sanctioned: 10 } as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const result = await gatesUseCase.execute('f-app-02')
      expect(result.isSuccess).toBe(true)

      const gate5 = result.value!.gates.find((g) => g.code === 'GATE_5_FEMALE_COUNSELLING')
      expect(gate5?.status).toBe('PASSED')
      expect(gate5?.message).toContain('verified and attached')
    })
  })

  describe('Gate 6: Cross-Project PAN Duplicity Check', () => {
    it('fails closed when nominee PAN already has JOB_CONSUMED in another project', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'dup-app-01',
        application_code: 'EMP/PROJ-02/0005',
        project_id: 'PROJ-02',
        nominee_pan_hash: 'ALREADY_EMPLOYED_PAN_HASH',
        nominee_name: 'Ramesh Kumar',
        nominee_gender: 'M',
        state: 'WEBSITE_PUBLICATION',
        female_counselling_data: null,
        nominee_pool: {
          pooled_acreage: '2.0000' as any,
          status: 'THRESHOLD_MET',
          nominee_pool_contribution: [{ id: 'c1', status: 'ACTIVE' }],
        },
      } as any)

      // Ledger finds prior job consumed in project PROJ-01
      vi.mocked(db.entitlement_ledger.findFirst).mockResolvedValue({
        entry_id: 'prior-entry-99',
        proj_cd: 'PROJ-01',
        job_serial_code: 'JOB/PROJ-01/0003',
        delta_type: 'JOB_CONSUMED',
      } as any)

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([])
      vi.mocked(db.entitlement_ledger.count).mockResolvedValue(1)
      vi.mocked(db.project.findUnique).mockResolvedValue({ total_emp_sanctioned: 10 } as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const result = await gatesUseCase.execute('dup-app-01')
      expect(result.isSuccess).toBe(true)

      const gate6 = result.value!.gates.find((g) => g.code === 'GATE_6_PAN_DUPLICITY')
      expect(gate6?.status).toBe('FAILED')
      expect(gate6?.message).toContain('Nominee PAN has already consumed a job serial in project PROJ-01')
      expect(result.value!.can_appoint).toBe(false)
      expect(result.value!.all_gates_passed).toBe(false)
    })
  })

  describe('Gate 4: 21-Day Publication Window', () => {
    it('fails closed when workflow_freeze is still ACTIVE', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'pub-app-01',
        application_code: 'EMP/PROJ-01/0010',
        project_id: 'PROJ-01',
        nominee_pan_hash: 'CLEAN_PAN_HASH',
        nominee_name: 'Sunil Soren',
        nominee_gender: 'M',
        state: 'WEBSITE_PUBLICATION',
        publication_expires_ts: nowEpoch() + BigInt(86400),
        nominee_pool: {
          pooled_acreage: '2.2000' as any,
          status: 'THRESHOLD_MET',
          nominee_pool_contribution: [{ id: 'c1', status: 'ACTIVE' }],
        },
      } as any)

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([
        {
          freeze_id: 'fz-1',
          entity_type: 'employment_application',
          entity_id: 'pub-app-01',
          freeze_type: 'EMPLOYMENT_FROZEN',
          status: 'ACTIVE',
        } as any,
      ])

      vi.mocked(db.entitlement_ledger.findFirst).mockResolvedValue(null)
      vi.mocked(db.entitlement_ledger.count).mockResolvedValue(0)
      vi.mocked(db.project.findUnique).mockResolvedValue({ total_emp_sanctioned: 10 } as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const result = await gatesUseCase.execute('pub-app-01')
      expect(result.isSuccess).toBe(true)

      const gate4 = result.value!.gates.find((g) => g.code === 'GATE_4_PUBLICATION_WINDOW')
      expect(gate4?.status).toBe('FAILED')
      expect(gate4?.message).toContain('freeze is still ACTIVE')
      expect(result.value!.can_appoint).toBe(false)
    })
  })

  describe('Gate 1 & Gate 2: Pool Threshold and Active Contributions', () => {
    it('fails closed if any contribution in the pool is REVOKED', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'revoked-app-01',
        application_code: 'EMP/PROJ-01/0015',
        project_id: 'PROJ-01',
        nominee_pan_hash: 'CLEAN_PAN_HASH',
        nominee_name: 'Anup Bauri',
        nominee_gender: 'M',
        state: 'WEBSITE_PUBLICATION',
        nominee_pool: {
          pooled_acreage: '2.0000' as any,
          status: 'THRESHOLD_MET',
          nominee_pool_contribution: [
            { id: 'c1', status: 'ACTIVE' },
            { id: 'c2', status: 'REVOKED' }, // Revoked contribution
          ],
        },
      } as any)

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([])
      vi.mocked(db.entitlement_ledger.findFirst).mockResolvedValue(null)
      vi.mocked(db.entitlement_ledger.count).mockResolvedValue(0)
      vi.mocked(db.project.findUnique).mockResolvedValue({ total_emp_sanctioned: 10 } as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const result = await gatesUseCase.execute('revoked-app-01')
      expect(result.isSuccess).toBe(true)

      const gate2 = result.value!.gates.find((g) => g.code === 'GATE_2_CONTRIBUTIONS_ACTIVE')
      expect(gate2?.status).toBe('FAILED')
      expect(gate2?.message).toContain('contribution(s) are REVOKED')
      expect(result.value!.can_appoint).toBe(false)
    })
  })
})
