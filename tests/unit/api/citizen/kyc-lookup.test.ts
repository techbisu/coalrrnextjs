import { describe, it, expect, vi, beforeEach } from 'vitest'
import { POST as authKycLookupPost, normalizeDobToYYYYMMDD } from '@/app/api/citizen/auth/kyc-lookup/route'
import { POST as nominationKycLookupPost } from '@/app/api/citizen/nomination/kyc-lookup/route'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findUnique: vi.fn(),
    },
    land_owner: {
      findUnique: vi.fn(),
    },
  },
}))

function createPostRequest(body: any): NextRequest {
  return new NextRequest('http://localhost:3000/api/citizen/auth/kyc-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('KYC-Lookup Demographic Protection / DOB Verification (3.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('normalizeDobToYYYYMMDD', () => {
    it('normalizes various date formats to YYYY-MM-DD', () => {
      expect(normalizeDobToYYYYMMDD('1990-05-15')).toBe('1990-05-15')
      expect(normalizeDobToYYYYMMDD('15/05/1990')).toBe('1990-05-15')
      expect(normalizeDobToYYYYMMDD('15-05-1990')).toBe('1990-05-15')
      expect(normalizeDobToYYYYMMDD('1990/05/15')).toBe('1990-05-15')
      expect(normalizeDobToYYYYMMDD('')).toBeNull()
      expect(normalizeDobToYYYYMMDD(null)).toBeNull()
    })
  })

  describe('Demographic Protection on DOB Mismatch', () => {
    const validPan = 'ABCDE1234F'
    const panHash = IdentityCryptoService.hashPAN(validPan)!

    it('returns stored demographics when DOB matches exactly', async () => {
      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-1',
        pan_hash: panHash,
        full_name: 'Amit Kumar Sen',
        father_husband_name: 'Bimal Sen',
        gender: 'MALE',
        date_of_birth: '1985-06-20',
      } as any)

      const req = createPostRequest({ pan_number: validPan, dob: '1985-06-20' })
      const res = await authKycLookupPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.matched).toBe(true)
      expect(data.source).toBe('CITIZEN_ACCOUNT')
      expect(data.legal_name).toBe('Amit Kumar Sen')
      expect(data.father_husband_name).toBe('Bimal Sen')
      expect(data.is_service_verified).toBe(true)
      expect(data.read_only_fields).toEqual(['name', 'father_husband_name', 'gender'])
    })

    it('returns stored demographics when DOB matches across format variants (DD/MM/YYYY vs YYYY-MM-DD)', async () => {
      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-1',
        pan_hash: panHash,
        full_name: 'Amit Kumar Sen',
        father_husband_name: 'Bimal Sen',
        gender: 'MALE',
        date_of_birth: '1985-06-20',
      } as any)

      const req = createPostRequest({ pan_number: validPan, dob: '20/06/1985' })
      const res = await authKycLookupPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.matched).toBe(true)
      expect(data.source).toBe('CITIZEN_ACCOUNT')
      expect(data.legal_name).toBe('Amit Kumar Sen')
    })

    it('FAILS CLOSED with MANUAL_ENTRY shape when request DOB does NOT match stored DOB', async () => {
      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-1',
        pan_hash: panHash,
        full_name: 'Amit Kumar Sen',
        father_husband_name: 'Bimal Sen',
        gender: 'MALE',
        date_of_birth: '1985-06-20',
      } as any)

      // Attacker or incorrect DOB entered
      const req = createPostRequest({ pan_number: validPan, dob: '1995-12-31' })
      const res = await authKycLookupPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      // Demographic protection: Do NOT reveal stored full_name or demographics
      expect(data.matched).toBe(false)
      expect(data.source).toBe('MANUAL_ENTRY')
      expect(data.legal_name).toBe('')
      expect(data.father_husband_name).toBe('')
      expect(data.gender).toBe('')
      expect(data.is_service_verified).toBe(false)
      expect(data.read_only_fields).toEqual([])
    })

    it('FAILS CLOSED with MANUAL_ENTRY shape when stored DOB is missing or null', async () => {
      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-3',
        pan_hash: panHash,
        full_name: 'Amit Kumar Sen',
        father_husband_name: 'Bimal Sen',
        gender: 'MALE',
        date_of_birth: null,
      } as any)

      const req = createPostRequest({ pan_number: validPan, dob: '1985-06-20' })
      const res = await authKycLookupPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.matched).toBe(false)
      expect(data.source).toBe('MANUAL_ENTRY')
      expect(data.legal_name).toBe('')
      expect(data.is_service_verified).toBe(false)
    })

    it('nomination KYC route provides the exact same demographic protection', async () => {
      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-2',
        pan_hash: panHash,
        full_name: 'Priya Sharma',
        father_husband_name: 'Rajesh Sharma',
        gender: 'FEMALE',
        date_of_birth: '1992-04-10',
      } as any)

      const mismatchReq = createPostRequest({ pan_number: validPan, dob: '2000-01-01' })
      const res = await nominationKycLookupPost(mismatchReq)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.matched).toBe(false)
      expect(data.source).toBe('MANUAL_ENTRY')
      expect(data.legal_name).toBe('')
    })
  })
})
