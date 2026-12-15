/**
 * tests/unit/employment/employment-patch-gating.test.ts
 *
 * Unit tests for:
 * 1. State transition validation in PATCH /api/employment/[id]
 * 2. Statutory form payload state-gating in PATCH /api/employment/[id]
 * 3. Fail-closed Gate 8 execution in CheckApplicationGatesUseCase
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/employment/[id]/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'

const { mockAdvanceExecute } = vi.hoisted(() => ({
  mockAdvanceExecute: vi.fn(),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    process: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    workflow_action: {
      create: vi.fn(),
    },
  },
}))

vi.mock('@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase', () => ({
  AdvanceEmploymentWorkflowUseCase: vi.fn().mockImplementation(() => ({
    execute: mockAdvanceExecute,
  })),
}))

describe('PATCH /api/employment/[id] Gating & Transition Validation', () => {
  const sampleUser = {
    id: 99,
    name: 'Test Officer',
    email: 'officer@ecl.gov.in',
    roles: ['Admin', 'GM_LRE'],
    permissions: ['employment.approve', 'employment.reject', 'workflow.approve'],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockAdvanceExecute.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { id: 'act-1' },
    })
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: sampleUser as any,
    } as any)
  })

  function createPatchRequest(id: string, body: any) {
    return new NextRequest(`http://localhost:3000/api/employment/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  describe('Authorization and basic checks', () => {
    it('returns 401 when authorization fails', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }),
      } as any)

      const req = createPatchRequest('app-1', { state: 'FORM_V_SUBMITTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-1' }) })
      expect(res.status).toBe(401)
    })

    it('returns 404 when application is not found', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue(null)

      const req = createPatchRequest('nonexistent-app', { state: 'FORM_V_SUBMITTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'nonexistent-app' }) })
      expect(res.status).toBe(404)
      const data = await res.json()
      expect(data.error).toContain('Employment application not found')
    })
  })

  describe('State Transition Gating', () => {
    it('rejects transitions from terminal state APPOINTED', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-terminal-1',
        application_code: 'EMP/PRJ/0001',
        state: EMPLOYMENT_STATES.APPOINTED,
        proj_cd: 'PRJ01',
      } as any)

      const req = createPatchRequest('app-terminal-1', { state: 'WEBSITE_PUBLICATION' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-terminal-1' }) })
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain("Cannot transition application from terminal state 'APPOINTED'")
    })

    it('rejects transitions from terminal state REJECTED', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-terminal-2',
        application_code: 'EMP/PRJ/0002',
        state: EMPLOYMENT_STATES.REJECTED,
        proj_cd: 'PRJ01',
      } as any)

      const req = createPatchRequest('app-terminal-2', { state: 'FORM_V_SUBMITTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-terminal-2' }) })
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain("Cannot transition application from terminal state 'REJECTED'")
    })

    it('rejects out-of-order state transitions (e.g. FORM_V_SUBMITTED -> WEBSITE_PUBLICATION)', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-jump-1',
        application_code: 'EMP/PRJ/0003',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        proj_cd: 'PRJ01',
      } as any)

      const req = createPatchRequest('app-jump-1', { state: 'WEBSITE_PUBLICATION' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-jump-1' }) })
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain("Invalid state transition from 'FORM_V_SUBMITTED' to 'WEBSITE_PUBLICATION'")
      expect(data.error).toContain('Allowed transitions: ACCEPTED, REJECTED')
    })

    it('rejects direct transition to APPOINTED with instructive 400', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-pub-1',
        application_code: 'EMP/PRJ/0004',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        proj_cd: 'PRJ01',
      } as any)

      const req = createPatchRequest('app-pub-1', { state: 'APPOINTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-pub-1' }) })
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('Direct transition to APPOINTED is forbidden. Use the POST /api/employment/[id]/appoint endpoint.')
    })

    it('allows valid forward transition (FORM_V_SUBMITTED -> ACCEPTED)', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-valid-1',
        application_code: 'EMP/PRJ/0005',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        proj_cd: 'PRJ01',
      } as any)
      vi.mocked(db.application.update).mockResolvedValue({
        application_id: 'app-valid-1',
        state: EMPLOYMENT_STATES.ACCEPTED,
      } as any)

      const req = createPatchRequest('app-valid-1', { state: 'ACCEPTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-valid-1' }) })
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.state).toBe(EMPLOYMENT_STATES.ACCEPTED)
    })

    it('allows valid return transition (AREA_VERIFICATION -> PROPOSAL_DRAFTED)', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-valid-2',
        application_code: 'EMP/PRJ/0006',
        state: EMPLOYMENT_STATES.AREA_VERIFICATION,
        proj_cd: 'PRJ01',
      } as any)
      vi.mocked(db.application.update).mockResolvedValue({
        application_id: 'app-valid-2',
        state: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      } as any)

      const req = createPatchRequest('app-valid-2', { state: 'PROPOSAL_DRAFTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-valid-2' }) })
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.state).toBe(EMPLOYMENT_STATES.PROPOSAL_DRAFTED)
      expect(mockAdvanceExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-valid-2',
          action: 'RETURN',
          toState: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        })
      )
      const updateCall = vi.mocked(db.application.update).mock.calls[0]?.[0] as any
      expect(updateCall.data.state).toBeUndefined()
    })

    it('routes SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via AdvanceEmploymentWorkflowUseCase when explicitly requested with form_v_data & form_vi_data', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-signed-1',
        application_code: 'EMP/PRJ/0010',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        proj_cd: 'PRJ01',
      } as any)
      vi.mocked(db.application.update).mockResolvedValue({
        application_id: 'app-signed-1',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      } as any)

      const req = createPatchRequest('app-signed-1', {
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        form_v_data: { signed_file_id: 'file-v-1' },
        form_vi_data: { signed_file_id: 'file-vi-1' },
      })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-signed-1' }) })
      expect(res.status).toBe(200)
      expect(mockAdvanceExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-signed-1',
          action: 'SUBMIT_SIGNED_COPIES',
          toState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        })
      )
      const updateCall = vi.mocked(db.application.update).mock.calls[0]?.[0] as any
      expect(updateCall.data.state).toBeUndefined()
    })

    it('rejects SIGNED_COPY_PENDING -> FORM_V_SUBMITTED when form_v_data or form_vi_data is missing', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-signed-missing',
        application_code: 'EMP/PRJ/0011',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        proj_cd: 'PRJ01',
      } as any)

      const req = createPatchRequest('app-signed-missing', {
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        form_v_data: { signed_file_id: 'file-v-1' },
      })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-signed-missing' }) })
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('FORM_V_SUBMITTED transition requires both form_v_data and form_vi_data')
      expect(mockAdvanceExecute).not.toHaveBeenCalled()
    })

    it('auto-routes SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via AdvanceEmploymentWorkflowUseCase when both form_v_data and form_vi_data are provided without state', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-signed-auto',
        application_code: 'EMP/PRJ/0012',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        proj_cd: 'PRJ01',
      } as any)
      vi.mocked(db.application.update).mockResolvedValue({
        application_id: 'app-signed-auto',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      } as any)

      const req = createPatchRequest('app-signed-auto', {
        form_v_data: { signed_file_id: 'file-v-1' },
        form_vi_data: { signed_file_id: 'file-vi-1' },
      })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-signed-auto' }) })
      expect(res.status).toBe(200)
      expect(mockAdvanceExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-signed-auto',
          action: 'SUBMIT_SIGNED_COPIES',
          toState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        })
      )
      const updateCall = vi.mocked(db.application.update).mock.calls[0]?.[0] as any
      expect(updateCall.data.state).toBeUndefined()
    })

    it('allows valid reject transition (UNIT_VERIFICATION -> REJECTED)', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-valid-3',
        application_code: 'EMP/PRJ/0007',
        state: EMPLOYMENT_STATES.UNIT_VERIFICATION,
        proj_cd: 'PRJ01',
      } as any)
      vi.mocked(db.application.update).mockResolvedValue({
        application_id: 'app-valid-3',
        state: EMPLOYMENT_STATES.REJECTED,
      } as any)

      const req = createPatchRequest('app-valid-3', { state: 'REJECTED' })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'app-valid-3' }) })
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.state).toBe(EMPLOYMENT_STATES.REJECTED)
    })
  })

  describe('Statutory Form Payload State-Gating', () => {
    describe('female_counselling_data', () => {
      it('rejects female_counselling_data when application is in FORM_V_SUBMITTED', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-1',
          state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          proj_cd: 'PRJ01',
        } as any)

        const req = createPatchRequest('app-gate-1', {
          female_counselling_data: { counselled_by: 'Officer', date: '2026-11-20' },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-1' }) })
        expect(res.status).toBe(400)
        const data = await res.json()
        expect(data.error).toContain("female_counselling_data update forbidden: application is in state 'FORM_V_SUBMITTED'")
        expect(data.error).toContain('Permitted states: HQ_SCREENING, WEBSITE_PUBLICATION')
      })

      it('permits female_counselling_data in HQ_SCREENING', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-2',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          proj_cd: 'PRJ01',
        } as any)
        vi.mocked(db.application.update).mockResolvedValue({
          application_id: 'app-gate-2',
          female_counselling_data: { counselled: true },
        } as any)

        const req = createPatchRequest('app-gate-2', {
          female_counselling_data: { counselled: true },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-2' }) })
        expect(res.status).toBe(200)
      })

      it('permits female_counselling_data in WEBSITE_PUBLICATION', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-3',
          state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          proj_cd: 'PRJ01',
        } as any)
        vi.mocked(db.application.update).mockResolvedValue({
          application_id: 'app-gate-3',
          female_counselling_data: { counselled: true },
        } as any)

        const req = createPatchRequest('app-gate-3', {
          female_counselling_data: { counselled: true },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-3' }) })
        expect(res.status).toBe(200)
      })
    })

    describe('screening_data', () => {
      it('rejects screening_data when state is not HQ_SCREENING', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-4',
          state: EMPLOYMENT_STATES.AREA_VERIFICATION,
          proj_cd: 'PRJ01',
        } as any)

        const req = createPatchRequest('app-gate-4', {
          screening_data: { committee_approved: true },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-4' }) })
        expect(res.status).toBe(400)
        const data = await res.json()
        expect(data.error).toContain("screening_data update forbidden: application is in state 'AREA_VERIFICATION'")
        expect(data.error).toContain('Permitted state: HQ_SCREENING')
      })

      it('permits screening_data in HQ_SCREENING', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-5',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          proj_cd: 'PRJ01',
        } as any)
        vi.mocked(db.application.update).mockResolvedValue({
          application_id: 'app-gate-5',
          screening_data: { committee_approved: true },
        } as any)

        const req = createPatchRequest('app-gate-5', {
          screening_data: { committee_approved: true },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-5' }) })
        expect(res.status).toBe(200)
      })
    })

    describe('publication_data', () => {
      it('rejects publication_data when state is not WEBSITE_PUBLICATION', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-6',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          proj_cd: 'PRJ01',
        } as any)

        const req = createPatchRequest('app-gate-6', {
          publication_data: { notice_no: 'NOT-001' },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-6' }) })
        expect(res.status).toBe(400)
        const data = await res.json()
        expect(data.error).toContain("publication_data update forbidden: application is in state 'HQ_SCREENING'")
        expect(data.error).toContain('Permitted state: WEBSITE_PUBLICATION')
      })

      it('permits publication_data in WEBSITE_PUBLICATION', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-gate-7',
          state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          proj_cd: 'PRJ01',
        } as any)
        vi.mocked(db.application.update).mockResolvedValue({
          application_id: 'app-gate-7',
          publication_data: { notice_no: 'NOT-001' },
        } as any)

        const req = createPatchRequest('app-gate-7', {
          publication_data: { notice_no: 'NOT-001' },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-gate-7' }) })
        expect(res.status).toBe(200)
      })
    })

    describe('form_v_data', () => {
      it('permits form_v_data in SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED, and UNIT_VERIFICATION', async () => {
        for (const state of [
          EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
          EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          EMPLOYMENT_STATES.ACCEPTED,
          EMPLOYMENT_STATES.UNIT_VERIFICATION,
        ]) {
          vi.mocked(db.application.findUnique).mockResolvedValue({
            application_id: `app-fv-${state}`,
            state,
            proj_cd: 'PRJ01',
          } as any)
          vi.mocked(db.application.update).mockResolvedValue({
            application_id: `app-fv-${state}`,
            form_v_data: { form_v_ref: 'REF-1' },
          } as any)

          const req = createPatchRequest(`app-fv-${state}`, {
            form_v_data: { form_v_ref: 'REF-1' },
          })
          const res = await PATCH(req, { params: Promise.resolve({ id: `app-fv-${state}` }) })
          expect(res.status).toBe(200)
        }
      })

      it('rejects form_v_data in AREA_VERIFICATION', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-fv-fail',
          state: EMPLOYMENT_STATES.AREA_VERIFICATION,
          proj_cd: 'PRJ01',
        } as any)

        const req = createPatchRequest('app-fv-fail', {
          form_v_data: { form_v_ref: 'REF-1' },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-fv-fail' }) })
        expect(res.status).toBe(400)
        const data = await res.json()
        expect(data.error).toContain("form_v_data update forbidden: application is in state 'AREA_VERIFICATION'")
        expect(data.error).toContain('Permitted states: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED, UNIT_VERIFICATION')
      })
    })

    describe('form_vi_data', () => {
      it('permits form_vi_data in SIGNED_COPY_PENDING, FORM_V_SUBMITTED, and UNIT_VERIFICATION', async () => {
        for (const state of [
          EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
          EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          EMPLOYMENT_STATES.UNIT_VERIFICATION,
        ]) {
          vi.mocked(db.application.findUnique).mockResolvedValue({
            application_id: `app-fvi-${state}`,
            state,
            proj_cd: 'PRJ01',
          } as any)
          vi.mocked(db.application.update).mockResolvedValue({
            application_id: `app-fvi-${state}`,
            form_vi_data: { medical_fitness: true },
          } as any)

          const req = createPatchRequest(`app-fvi-${state}`, {
            form_vi_data: { medical_fitness: true },
          })
          const res = await PATCH(req, { params: Promise.resolve({ id: `app-fvi-${state}` }) })
          expect(res.status).toBe(200)
        }
      })

      it('rejects form_vi_data in HQ_SCREENING', async () => {
        vi.mocked(db.application.findUnique).mockResolvedValue({
          application_id: 'app-fvi-fail',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          proj_cd: 'PRJ01',
        } as any)

        const req = createPatchRequest('app-fvi-fail', {
          form_vi_data: { medical_fitness: true },
        })
        const res = await PATCH(req, { params: Promise.resolve({ id: 'app-fvi-fail' }) })
        expect(res.status).toBe(400)
        const data = await res.json()
        expect(data.error).toContain("form_vi_data update forbidden: application is in state 'HQ_SCREENING'")
        expect(data.error).toContain('Permitted states: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, UNIT_VERIFICATION')
      })
    })
  })
})

describe('CheckApplicationGatesUseCase Fail-Closed Verification (Gate 8)', () => {
  let mockRepo: Partial<IEmploymentRepository>
  let useCase: CheckApplicationGatesUseCase

  beforeEach(() => {
    mockRepo = {
      findApplicationById: vi.fn(),
      getProjectByCode: vi.fn(),
      getActiveFreezesForEntity: vi.fn(),
      getExistingJobConsumption: vi.fn(),
      countConsumedJobsForProject: vi.fn(),
      getUnpossessedPlots: vi.fn(),
      getMonetaryExhaustedSharesForPool: vi.fn().mockResolvedValue([]),
    }
    useCase = new CheckApplicationGatesUseCase(mockRepo as IEmploymentRepository)
  })

  it('fails Gate 8 closed when database query throws an error', async () => {
    const mockApp = {
      application_id: 'app-err-1',
      application_code: 'EMP/PRJ001/0009',
      pool_id: 'pool-err-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-err',
      nominee_name: 'Bob Error',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'ACCEPTED',
        pooled_acreage: 2.5,
        nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'srg-1' }],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(mockApp as any)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: 'PRJ001',
      totalEmpSanctioned: 50,
    } as any)
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(5)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockRejectedValue(
      new Error('Connection timeout to acquisition database')
    )

    const result = await useCase.execute('app-err-1')

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.all_gates_passed).toBe(false)
    expect(val.can_appoint).toBe(false)

    const gate8 = val.gates.find((g) => g.code === 'GATE_8_PATTA_POSSESSION')
    expect(gate8).toBeDefined()
    expect(gate8?.status).toBe('FAILED')
    expect(gate8?.message).toContain('Patta possession verification failed: Connection timeout to acquisition database')
  })
})
