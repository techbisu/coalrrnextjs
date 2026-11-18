import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/register/route'
import { db } from '@/lib/db'
import { verifyOTP } from '@/lib/otp'
import { bindCitizenAccount, createCitizenSession } from '@/lib/citizen-auth'

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/lib/otp', () => ({
  verifyOTP: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  bindCitizenAccount: vi.fn(),
  createCitizenSession: vi.fn(),
}))

describe('POST /api/auth/register Security Guardrails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function createRequest(body: any): NextRequest {
    return new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  describe('Vulnerability 2 (HIGH): Unverified Mobile Number Binding Verification', () => {
    it('should reject when sessionId or otp is missing', async () => {
      const req = createRequest({
        mobile: '9876543210',
        name: 'John Doe',
        pan_number: 'ABCDE1234F',
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/Invalid request body|OTP session ID and verification code are required/)
    })

    it('should reject when OTP verification fails', async () => {
      vi.mocked(verifyOTP).mockResolvedValue({
        success: false,
        error: 'Invalid or expired OTP',
      } as any)

      const req = createRequest({
        sessionId: 'session-123',
        otp: '000000',
        mobile: '9876543210',
        name: 'John Doe',
        pan_number: 'ABCDE1234F',
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('Invalid or expired OTP')
    })

    it('should reject when OTP session contact does not match the registration mobile', async () => {
      vi.mocked(verifyOTP).mockResolvedValue({
        success: true,
        session: { contact_value: '9999999999' },
      } as any)

      const req = createRequest({
        sessionId: 'session-123',
        otp: '123456',
        mobile: '9876543210', // attacker mobile different from verified session
        name: 'John Doe',
        pan_number: 'ABCDE1234F',
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/OTP was not issued for this mobile number/)
    })
  })

  describe('Vulnerability 1 (CRITICAL): Pre-Authentication Account Takeover Verification', () => {
    it('should reject registration if PAN is already registered and active with VERIFIED KYC', async () => {
      vi.mocked(verifyOTP).mockResolvedValue({
        success: true,
        session: { contact_value: '9876543210' },
      } as any)

      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'acc-existing-victim',
        status: 'ACTIVE',
        kyc_status: 'VERIFIED',
      } as any)

      const req = createRequest({
        sessionId: 'session-123',
        otp: '123456',
        mobile: '9876543210',
        name: 'Attacker Attempting Takeover',
        pan_number: 'ABCDE1234F',
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/This PAN is already registered. Please log in with your verified mobile number./)
      expect(bindCitizenAccount).not.toHaveBeenCalled()
    })

    it('should successfully register and bind account when PAN is new and OTP is verified', async () => {
      vi.mocked(verifyOTP).mockResolvedValue({
        success: true,
        session: { contact_value: '9876543210' },
      } as any)

      vi.mocked(db.account.findUnique).mockResolvedValue(null)

      vi.mocked(bindCitizenAccount).mockResolvedValue({
        account: {
          id: 'new-account-id',
          pan_hash: 'hash123',
          kyc_status: 'VERIFIED',
          full_name: 'Legitimate Citizen',
        },
      } as any)

      const req = createRequest({
        sessionId: 'session-123',
        otp: '123456',
        mobile: '9876543210',
        name: 'Legitimate Citizen',
        pan_number: 'ABCDE1234F',
        dob: '1990-01-01',
      })
      const res = await POST(req)
      expect(res.status).toBe(201)
      const data = await res.json()
      expect(data.user.id).toBe('new-account-id')
      expect(bindCitizenAccount).toHaveBeenCalledTimes(1)
      expect(createCitizenSession).toHaveBeenCalledWith('new-account-id')
    })
  })
})
