import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaCitizenRepository } from '@/infrastructure/persistence/repositories/PrismaCitizenRepository'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { bindCitizenAccount } from '@/lib/citizen-auth'
import { Container } from '@/core/di/Container'

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    account: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    consent: {
      create: vi.fn(),
    },
  },
}))

describe('Citizen Mobile Auth & DoS Prevention', () => {
  let repository: PrismaCitizenRepository

  beforeEach(() => {
    vi.clearAllMocks()
    repository = new PrismaCitizenRepository()
  })

  describe('PrismaCitizenRepository.findAccountByMobile', () => {
    it('should return account via O(1) mobile_hash index lookup when column exists', async () => {
      const mobile = '9876543210'
      const expectedHash = IdentityCryptoService.hashMobile(mobile)!

      const mockRecord = {
        id: 'acc-123',
        owner_id: null,
        pan_hash: 'pan-hash-123',
        full_name: 'Fast Lookup User',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        mobile_hash: expectedHash,
      }

      vi.mocked(db.$queryRaw).mockResolvedValue([mockRecord] as any)

      const result = await repository.findAccountByMobile(mobile)

      expect(result).toBeTruthy()
      expect(result?.id).toBe('acc-123')
      expect(db.$queryRaw).toHaveBeenCalledTimes(1)
      expect(db.account.findMany).not.toHaveBeenCalled() // No full table scan!
    })

    it('should fall back gracefully to decryption scan if mobile_hash query fails (pre-migration)', async () => {
      const mobile = '9876543210'
      const encryptedMobile = IdentityCryptoService.encrypt(mobile)

      // Simulate DB error because column mobile_hash does not exist yet
      vi.mocked(db.$queryRaw).mockRejectedValue(new Error('column citizen.account.mobile_hash does not exist'))

      vi.mocked(db.account.findMany).mockResolvedValue([
        {
          id: 'acc-legacy-1',
          owner_id: null,
          pan_hash: 'pan-hash-legacy',
          full_name: 'Legacy User',
          kyc_status: 'VERIFIED',
          status: 'ACTIVE',
          mobile_number_enc: encryptedMobile,
          pan_number_enc: null,
          consent_file_id: null,
          date_of_birth: null,
          father_husband_name: null,
          gender: null,
        },
      ] as any)

      const result = await repository.findAccountByMobile(mobile)

      expect(result).toBeTruthy()
      expect(result?.id).toBe('acc-legacy-1')
      expect(db.account.findMany).toHaveBeenCalledTimes(1)
    })

    it('should return null for invalid mobile numbers (< 10 digits)', async () => {
      const result = await repository.findAccountByMobile('12345')
      expect(result).toBeNull()
      expect(db.$queryRaw).not.toHaveBeenCalled()
      expect(db.account.findMany).not.toHaveBeenCalled()
    })
  })

  describe('bindCitizenAccount Defense-in-Depth', () => {
    it('should prevent hijacking an existing ACTIVE + VERIFIED PAN with a different mobile', async () => {
      const pan = 'ABCDE1234F'
      const panHash = IdentityCryptoService.hashPAN(pan)!
      const victimMobileEnc = IdentityCryptoService.encrypt('9876543210')

      vi.spyOn(Container.citizenRepository, 'findAccountByPanHash').mockResolvedValue({
        id: 'acc-victim',
        pan_hash: panHash,
        status: 'ACTIVE',
        kyc_status: 'VERIFIED',
        full_name: 'Victim User',
        mobile_number_enc: victimMobileEnc,
        owner_id: null,
      })

      const attackerMobile = '9111111111'
      const res = await bindCitizenAccount({
        panNumber: pan,
        verifiedMobile: attackerMobile,
        fullName: 'Attacker Name',
      })

      expect(res.account).toBeNull()
      expect(res.error).toMatch(/This PAN is already registered and verified under another mobile number/)
    })
  })
})
