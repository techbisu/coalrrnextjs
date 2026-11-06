import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/citizen/employment/apply/route'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { applyEmploymentUseCase } from '@/infrastructure/di/modules/employment.di'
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
  },
}))

vi.mock('@/infrastructure/di/modules/employment.di', () => ({
  applyEmploymentUseCase: {
    execute: vi.fn(),
  },
}))

describe('Citizen Employment Apply Route (/api/citizen/employment/apply)', () => {
  const nomineePan = 'ABCDE1234F'
  const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET handler', () => {
    it('returns 401 if citizen is not authenticated', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply?pool_id=pool-1')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(401)
      expect(data.error).toContain('Unauthorized')
    })

    it('returns 400 if pool_id query parameter is missing', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(400)
      expect(data.error).toContain('pool_id query parameter is required')
    })

    it('returns 404 if nominee pool is not found', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply?pool_id=00000000-0000-0000-0000-000000000001')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(404)
      expect(data.error).toContain('Nominee pool not found')
    })

    it('returns 400 if pool threshold is not met', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-1',
        proj_cd: 'PRJ001',
        nominee_pan_hash: nomineePanHash,
        nominee_name: 'John Doe',
        status: 'FORMING',
        pooled_acreage: '1.2000' as any,
        apply_button_unlocked: false,
        nominee_pool_contribution: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply?pool_id=pool-1')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(400)
      expect(data.error).toContain('POOL_THRESHOLD_NOT_MET')
    })

    it('returns 403 if candidate PAN hash does not match pool nominee PAN hash', async () => {
      const otherPanHash = IdentityCryptoService.hashPAN('ZZZZZ9999K')!

      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-other',
        name: 'Other Person',
        full_name: 'Other Person',
        pan_hash: otherPanHash,
        pan_last4: '9999',
        pan_number: 'ZZZZZ9999K',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-1',
        proj_cd: 'PRJ001',
        nominee_pan_hash: nomineePanHash,
        nominee_name: 'John Doe',
        status: 'THRESHOLD_MET',
        pooled_acreage: '2.0000' as any,
        apply_button_unlocked: true,
        nominee_pool_contribution: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply?pool_id=pool-1')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(403)
      expect(data.error).toContain('UNAUTHORIZED_NOMINEE_IDENTITY')
    })

    it('returns 200 with prefill data when statutory criteria are satisfied', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        mobile: '9876543210',
        father_husband_name: 'Richard Doe',
        gender: 'M',
        date_of_birth: '1995-05-15',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-1',
        proj_cd: 'PRJ001',
        nominee_pan_hash: nomineePanHash,
        nominee_name: 'John Doe',
        status: 'THRESHOLD_MET',
        pooled_acreage: '2.5000' as any,
        apply_button_unlocked: true,
        nominee_pool_contribution: [],
        land_owner: {
          full_name: 'Landowner Family',
          permanent_address: 'Village A, PO B, Dist C',
          caste_category: 'General',
        },
        project: {
          projCd: 'PRJ001',
          projNm: 'ECL Coal Mine Project',
        },
      } as any)

      vi.mocked(db.paf_family_member.findFirst).mockResolvedValue(null)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply?pool_id=pool-1')
      const res = await GET(req)
      const data = await res.json()

      expect(res.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.prefill_data.form_v.nominee_name).toBe('John Doe')
      expect(data.prefill_data.form_v.nominee_pan).toBe(nomineePan)
      expect(data.is_paf).toBe(false)
    })
  })

  describe('POST handler', () => {
    it('returns 401 if citizen is not authenticated', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(401)
      expect(data.error).toContain('Unauthorized')
    })

    it('returns 400 if request body fails Zod schema validation', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'not-a-uuid',
          form_v: {},
          form_vi: {},
        }),
      })

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(400)
      expect(data.error).toBe('Validation failed')
      expect(data.issues).toBeDefined()
    })

    it('returns 403 if candidate PAN in Form-V does not match citizen identity', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          form_v: {
            nominee_name: 'Someone Else',
            nominee_father_name: 'Other Father',
            nominee_gender: 'M',
            nominee_dob: '1995-05-15',
            nominee_category: 'General',
            nominee_education: 'Graduate',
            nominee_pan: 'ZZZZZ9999K', // Mismatched PAN
            nominee_address: 'Village A, PO B',
            nominee_phone: '9876543210',
            identification_mark_1: 'Mark',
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
      const data = await res.json()

      expect(res.status).toBe(403)
      expect(data.error).toContain('UNAUTHORIZED_NOMINEE_IDENTITY')
    })

    it('returns 200 and persists application when submission is valid', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-1',
        name: 'John Doe',
        full_name: 'John Doe',
        pan_hash: nomineePanHash,
        pan_last4: '1234',
        pan_number: nomineePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const mockApp = {
        application_id: 'app-uuid',
        application_code: 'EMP/PRJ001/0001',
        pool_id: '00000000-0000-0000-0000-000000000001',
        proj_cd: 'PRJ001',
        nominee_pan_hash: nomineePanHash,
        nominee_name: 'John Doe',
        state: 'SUBMITTED',
        entry_by: 'citizen-1',
      }
      vi.mocked(applyEmploymentUseCase.execute).mockResolvedValue(Result.ok(mockApp))

      const req = new NextRequest('http://localhost:3000/api/citizen/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          form_v: {
            nominee_name: 'John Doe',
            nominee_father_name: 'Richard Doe',
            nominee_gender: 'M',
            nominee_dob: '1995-05-15',
            nominee_category: 'General',
            nominee_education: 'Graduate',
            nominee_pan: nomineePan,
            nominee_address: 'Village A, PO B, Dist C',
            nominee_phone: '9876543210',
            identification_mark_1: 'Mole on right hand',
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
      const data = await res.json()

      expect(res.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.application).toEqual(mockApp)
      expect(applyEmploymentUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          pool_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          citizen_pan: nomineePan,
          is_citizen_submission: true,
        })
      )
    })
  })
})
