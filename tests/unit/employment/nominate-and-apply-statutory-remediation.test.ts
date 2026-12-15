import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST as nominatePOST } from '@/app/api/nominate/route'
import { POST as applyPOST } from '@/app/api/employment/apply/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { nominateEmploymentUseCase, applyEmploymentUseCase } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'
import { Result } from '@/core/result/Result'
import { employmentConfig } from '@/core/config/employment.config'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  nominateEmploymentUseCase: {
    execute: vi.fn(),
  },
  applyEmploymentUseCase: {
    execute: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    employment_nominee_pool: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    file_attachment: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    project: {
      findUnique: vi.fn(),
    },
    form_i_claim: {
      findUnique: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    $queryRawUnsafe: vi.fn(),
  },
}))

describe('Statutory Nomination & Employment Application Remediation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'test-user-1', roles: ['officer'] } as any,
    } as any)
  })

  describe('1. POST /api/nominate — Aadhaar Purge & Strict Fail-Loud Project Resolution', () => {
    it('rejects nomination if nominee_pan_hash is missing (rejects Aadhaar hash alone)', async () => {
      const req = new NextRequest('http://localhost:3000/api/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominee_aadhaar_hash: 'AADHAAR_HASH_9999',
          nominee_name: 'Test Nominee',
          claimId: 'claim-1',
          share_acres: '2.0',
        }),
      })

      const res = await nominatePOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('nominee_pan_hash is required')
      expect(nominateEmploymentUseCase.execute).not.toHaveBeenCalled()
    })

    it('returns 400 Bad Request when project resolution fails', async () => {
      vi.mocked(nominateEmploymentUseCase.execute).mockResolvedValue(
        Result.fail(
          "PROJECT_RESOLUTION_FAILED: Cannot establish project for claim 'claim-no-proj'. Claim has no associated plot schedule, proposal, or valid project code."
        )
      )

      const req = new NextRequest('http://localhost:3000/api/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominee_pan_hash: 'ABCDE1234F'.repeat(6).slice(0, 64),
          nominee_name: 'Test Nominee',
          claimId: 'claim-no-proj',
          share_acres: '2.0',
        }),
      })

      const res = await nominatePOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('PROJECT_RESOLUTION_FAILED')
    })

    it('returns 201 Created when nomination succeeds with valid pan and project', async () => {
      const mockResult = {
        pool_id: 'pool-uuid-1',
        proj_cd: 'PROJ_001',
        nominee_pan_hash: 'HASH64',
        nominee_name: 'Test Nominee',
      }
      vi.mocked(nominateEmploymentUseCase.execute).mockResolvedValue(Result.ok(mockResult))

      const req = new NextRequest('http://localhost:3000/api/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominee_pan_hash: 'HASH64',
          nominee_name: 'Test Nominee',
          claimId: 'claim-1',
          share_acres: '2.0',
          proj_cd: 'PROJ_001',
        }),
      })

      const res = await nominatePOST(req)
      expect(res.status).toBe(201)
      const data = await res.json()
      expect(data.pool_id).toBe('pool-uuid-1')
      expect(data.proj_cd).toBe('PROJ_001')
    })

    it('returns 400 Bad Request when share_register is not found / verified', async () => {
      vi.mocked(nominateEmploymentUseCase.execute).mockResolvedValue(
        Result.fail(
          'No verified share_register found for claim claim-99. Employment nomination requires an adjudicated and verified land share from Module 3.'
        )
      )

      const req = new NextRequest('http://localhost:3000/api/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominee_pan_hash: 'HASH64',
          nominee_name: 'Test Nominee',
          claimId: 'claim-99',
          share_acres: '2.0',
        }),
      })

      const res = await nominatePOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('No verified share_register found for claim claim-99')
    })
  })

  describe('2. POST /api/employment/apply — Threshold Gate & Fail-Loud Project Resolution', () => {
    it('rejects if pool_id is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('pool_id is required')
    })

    it('rejects if nominee pool is not found', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'non-existent-pool' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('Nominee pool not found')
    })

    it('rejects if nominee pool threshold is not met (acreage < 2.0 or apply button locked)', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'forming-pool',
        proj_cd: 'PROJ_001',
        pooled_acreage: '1.5000',
        status: employmentConfig.poolStatuses.FORMING,
        apply_button_unlocked: false,
      } as any)

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'forming-pool' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('Nominee pool has not reached the 2.0000-acre threshold')
      expect(applyEmploymentUseCase.execute).not.toHaveBeenCalled()
    })

    it('rejects if pool has no proj_cd (fail-loud project resolution)', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-no-proj',
        proj_cd: '',
        pooled_acreage: '2.0000',
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        apply_button_unlocked: true,
      } as any)

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'pool-no-proj' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('PROJECT_RESOLUTION_FAILED')
      expect(data.error).toContain('proj_cd')
      expect(applyEmploymentUseCase.execute).not.toHaveBeenCalled()
    })

    it('rejects if pool proj_cd does not exist in master.project', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-invalid-proj',
        proj_cd: 'NON_EXISTENT_PROJ',
        pooled_acreage: '2.0000',
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        apply_button_unlocked: true,
      } as any)
      vi.mocked(db.project.findUnique).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'pool-invalid-proj' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('PROJECT_RESOLUTION_FAILED')
      expect(data.error).toContain('NON_EXISTENT_PROJ')
      expect(applyEmploymentUseCase.execute).not.toHaveBeenCalled()
    })

    it('rejects if signed Form-A attachment is missing on nominee pool (BR-FormA)', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-no-forma',
        proj_cd: 'PROJ_001',
        pooled_acreage: '2.5000',
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        apply_button_unlocked: true,
      } as any)
      vi.mocked(db.project.findUnique).mockResolvedValue({
        projCd: 'PROJ_001',
        projNm: 'Test Project',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { id: 'contrib-1', status: 'ACTIVE' },
      ] as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([] as any)

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'pool-no-forma' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('Form-A signed copy must be uploaded')
      expect(applyEmploymentUseCase.execute).not.toHaveBeenCalled()
    })

    it('delegates to applyEmploymentUseCase when threshold, project resolution, and Form-A pass', async () => {
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-valid',
        proj_cd: 'PROJ_001',
        pooled_acreage: '2.5000',
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        apply_button_unlocked: true,
      } as any)
      vi.mocked(db.project.findUnique).mockResolvedValue({
        projCd: 'PROJ_001',
        projNm: 'Test Project',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { id: 'contrib-1', status: 'ACTIVE' },
      ] as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([
        { entity_id: 'contrib-1', file_id: 'signed-form-a-file' },
      ] as any)

      const mockApp = {
        application_id: 'app-1',
        application_code: 'EMP/PROJ_001/0001',
        pool_id: 'pool-valid',
        proj_cd: 'PROJ_001',
        state: employmentConfig.appStates.POOLING,
      }
      vi.mocked(applyEmploymentUseCase.execute).mockResolvedValue(Result.ok(mockApp as any))

      const req = new NextRequest('http://localhost:3000/api/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: 'pool-valid' }),
      })

      const res = await applyPOST(req)
      expect(res.status).toBe(201)
      const data = await res.json()
      expect(data.application_code).toBe('EMP/PROJ_001/0001')
      expect(data.state).toBe(employmentConfig.appStates.POOLING)
      expect(applyEmploymentUseCase.execute).toHaveBeenCalledWith({
        pool_id: 'pool-valid',
        actor_id: 'test-user-1',
      })
    })
  })
})
