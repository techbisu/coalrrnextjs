import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/citizen/employment/apply/route'
import * as citizenAuth from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { Container } from '@/core/di/Container'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Result } from '@/core/result/Result'

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    employment_nominee_pool: {
      findUnique: vi.fn(),
    },
    paf_family_member: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
    },
    plot_schedule: {
      findMany: vi.fn(),
    },
    mouza: {
      findMany: vi.fn(),
    },
  },
}))

vi.mock('@/core/di/Container', () => ({
  Container: {
    applyEmploymentUseCase: {
      execute: vi.fn(),
    },
  },
}))

describe('Citizen Employment Apply Route (GET & POST)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET /api/citizen/employment/apply', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)
      const req = new NextRequest('http://localhost/api/citizen/employment/apply?pool_id=a0000000-0000-4000-8000-000000000001')
      const res = await GET(req)
      expect(res.status).toBe(401)
      const data = await res.json()
      expect(data.error).toContain('Unauthorized')
    })

    it('returns 400 when pool_id is missing', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: 'hash-1',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })
      const req = new NextRequest('http://localhost/api/citizen/employment/apply')
      const res = await GET(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('pool_id')
    })

    it('returns 404 when pool is not found', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: 'hash-1',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(null)
      const req = new NextRequest('http://localhost/api/citizen/employment/apply?pool_id=a0000000-0000-4000-8000-000000000001')
      const res = await GET(req)
      expect(res.status).toBe(404)
      const data = await res.json()
      expect(data.error).toContain('Nominee pool not found')
    })

    it('returns 400 when pool threshold is not met', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: 'hash-1',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'a0000000-0000-4000-8000-000000000001',
        status: 'FORMING',
        pooled_acreage: '1.2000',
        apply_button_unlocked: false,
      } as any)

      const req = new NextRequest('http://localhost/api/citizen/employment/apply?pool_id=a0000000-0000-4000-8000-000000000001')
      const res = await GET(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('POOL_THRESHOLD_NOT_MET')
    })

    it('returns 403 when citizen PAN does not match nominee PAN', async () => {
      const nomineePanHash = IdentityCryptoService.hashPAN('ABCDE1234F')!
      const outsiderPanHash = IdentityCryptoService.hashPAN('XYZAB9999K')!

      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'Outsider',
        full_name: 'Outsider',
        pan_hash: outsiderPanHash,
        pan_last4: '9999',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'a0000000-0000-4000-8000-000000000001',
        nominee_pan_hash: nomineePanHash,
        status: 'THRESHOLD_MET',
        pooled_acreage: '2.5000',
        apply_button_unlocked: true,
      } as any)

      const req = new NextRequest('http://localhost/api/citizen/employment/apply?pool_id=a0000000-0000-4000-8000-000000000001')
      const res = await GET(req)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toContain('UNAUTHORIZED_NOMINEE_IDENTITY')
    })

    it('returns 200 with prefill data when citizen is the nominee', async () => {
      const pan = 'ABCDE1234F'
      const panHash = IdentityCryptoService.hashPAN(pan)!

      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: panHash,
        pan_last4: '1234',
        pan_number: pan,
        mobile: '9876543210',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'a0000000-0000-4000-8000-000000000001',
        proj_cd: 'PRJ001',
        nominee_pan_hash: panHash,
        nominee_name: 'John Doe',
        status: 'THRESHOLD_MET',
        pooled_acreage: '2.5000',
        apply_button_unlocked: true,
        nominee_pool_contribution: [
          {
            id: 'contrib-1',
            plot_id: 'P101',
            share_acres: '1.5000',
            status: 'ACTIVE',
            share_register: {
              plot_no: '101',
              khatian_no: 'K202',
              mouza: 'Salpur',
              jl_no: '12',
              landowner_name: 'John Doe',
            },
          },
        ],
        application: [],
        land_owner: { full_name: 'John Doe', caste_category: 'General' },
        project: { projCd: 'PRJ001', projNm: 'Project One' },
      } as any)

      vi.mocked(db.paf_family_member.findFirst).mockResolvedValue(null)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([])
      vi.mocked(db.plot_schedule.findMany).mockResolvedValue([])
      vi.mocked(db.mouza.findMany).mockResolvedValue([])

      const req = new NextRequest('http://localhost/api/citizen/employment/apply?pool_id=a0000000-0000-4000-8000-000000000001')
      const res = await GET(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.prefill_data.form_v.nominee_name).toBe('John Doe')
      expect(data.prefill_data.form_v.nominee_pan).toBe(pan)
      expect(data.is_paf).toBe(false)
      expect(data.prefill_data.contributing_plots).toBeDefined()
      expect(data.prefill_data.contributing_plots).toHaveLength(1)
      expect(data.prefill_data.contributing_plots[0].plot_no).toBe('P101')
      expect(data.prefill_data.contributing_plots[0].share_acres).toBe(1.5)
      expect(data.prefill_data.contributing_plots[0].mouza).toBe('Salpur')
      expect(data.prefill_data.contributing_plots[0].landowner_name).toBe('John Doe')
      expect(data.contributing_plots).toBeDefined()
    })
  })

  describe('POST /api/citizen/employment/apply', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)
      const req = new NextRequest('http://localhost/api/citizen/employment/apply', {
        method: 'POST',
        body: JSON.stringify({}),
      })
      const res = await POST(req)
      expect(res.status).toBe(401)
    })

    it('returns 400 when body fails schema validation', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: 'hash-1',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })
      const req = new NextRequest('http://localhost/api/citizen/employment/apply', {
        method: 'POST',
        body: JSON.stringify({ pool_id: 'not-a-uuid' }),
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('Validation failed')
    })

    it('returns 403 when Form-V nominee PAN does not match citizen account', async () => {
      const citizenPan = 'ABCDE1234F'
      const formPan = 'XYZAB9999K'
      const citizenPanHash = IdentityCryptoService.hashPAN(citizenPan)!

      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: citizenPanHash,
        pan_last4: '1234',
        pan_number: citizenPan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const req = new NextRequest('http://localhost/api/citizen/employment/apply', {
        method: 'POST',
        body: JSON.stringify({
          pool_id: 'a0000000-0000-4000-8000-000000000001',
          form_v: {
            nominee_name: 'John Doe',
            nominee_father_name: 'Richard Doe',
            nominee_gender: 'M',
            nominee_dob: '1995-05-15',
            nominee_category: 'General',
            nominee_education: 'Graduate',
            nominee_pan: formPan,
            nominee_address: 'Village A, PO B, Dist C',
            nominee_phone: '9876543210',
            identification_mark_1: 'Mole on right arm',
            marital_status: 'Single',
            medical_fitness: true,
          },
          form_vi: {
            relationship_with_landloser: 'Son',
            never_employed_declaration: true,
            xor_acknowledgment: true,
          },
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toContain('UNAUTHORIZED_NOMINEE_IDENTITY')
    })

    it('returns 200 on successful application submission', async () => {
      const pan = 'ABCDE1234F'
      const panHash = IdentityCryptoService.hashPAN(pan)!

      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: panHash,
        pan_last4: '1234',
        pan_number: pan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const mockApp = {
        application_id: 'app-uuid',
        application_code: 'EMP/PRJ001/0001',
        state: 'SUBMITTED',
      }

      vi.mocked(Container.applyEmploymentUseCase.execute).mockResolvedValue(
        Result.ok(mockApp as any)
      )

      const req = new NextRequest('http://localhost/api/citizen/employment/apply', {
        method: 'POST',
        body: JSON.stringify({
          pool_id: 'a0000000-0000-4000-8000-000000000001',
          form_v: {
            nominee_name: 'John Doe',
            nominee_father_name: 'Richard Doe',
            nominee_gender: 'M',
            nominee_dob: '1995-05-15',
            nominee_category: 'General',
            nominee_education: 'Graduate',
            nominee_pan: pan,
            nominee_address: 'Village A, PO B, Dist C',
            nominee_phone: '9876543210',
            identification_mark_1: 'Mole on right arm',
            marital_status: 'Single',
            medical_fitness: true,
          },
          form_vi: {
            relationship_with_landloser: 'Son',
            never_employed_declaration: true,
            xor_acknowledgment: true,
          },
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.application.application_code).toBe('EMP/PRJ001/0001')
    })
  })
})
