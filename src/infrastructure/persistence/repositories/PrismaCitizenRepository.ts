import { db } from '@/lib/db'
import {
  ICitizenRepository,
  CitizenAccountRecord,
  CitizenSessionRecord,
  CreateCitizenSessionInput,
  UpsertCitizenAccountInput,
  RecordCitizenConsentInput,
} from '@/domain/repositories/ICitizenRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { nowEpoch } from '@/shared/utils/epoch'

export class PrismaCitizenRepository implements ICitizenRepository {
  async findSessionByToken(token: string): Promise<CitizenSessionRecord | null> {
    if (!token) return null
    const session = await db.session.findUnique({
      where: { token },
    })
    return session as CitizenSessionRecord | null
  }

  async createSession(data: CreateCitizenSessionInput): Promise<CitizenSessionRecord> {
    const session = await db.session.create({
      data: {
        id: data.id,
        citizen_id: data.citizen_id,
        token: data.token,
        expires_at: data.expires_at,
        ip_address: data.ip_address ?? undefined,
      },
    })
    return session as CitizenSessionRecord
  }

  async deleteSessionByToken(token: string): Promise<void> {
    if (!token) return
    await db.session.deleteMany({
      where: { token },
    })
  }

  async findAccountById(id: string): Promise<CitizenAccountRecord | null> {
    if (!id) return null
    const account = await db.account.findUnique({
      where: { id },
    })
    return account as CitizenAccountRecord | null
  }

  async findAccountByPanHash(panHash: string): Promise<CitizenAccountRecord | null> {
    if (!panHash) return null
    const account = await db.account.findUnique({
      where: { pan_hash: panHash },
    })
    return account as CitizenAccountRecord | null
  }

  async findAccountByMobile(mobileDigits: string): Promise<CitizenAccountRecord | null> {
    const cleanMobile = mobileDigits.replace(/\D/g, '')
    if (!cleanMobile || cleanMobile.length < 10) return null

    // Optimized DB scan:
    // 1. Utilize @@index([status], map: "idx_ca_status") partial index where status = 'ACTIVE'
    // 2. Filter out null mobile ciphertexts directly at DB layer
    // 3. Select only essential authentication projection columns to eliminate IO & payload overhead
    const candidateAccounts = await db.account.findMany({
      where: {
        status: 'ACTIVE',
        mobile_number_enc: { not: null },
      },
      select: {
        id: true,
        owner_id: true,
        pan_hash: true,
        full_name: true,
        kyc_status: true,
        status: true,
        consent_file_id: true,
        pan_number_enc: true,
        mobile_number_enc: true,
        date_of_birth: true,
        father_husband_name: true,
        gender: true,
      },
    })

    for (const account of candidateAccounts) {
      if (!account.mobile_number_enc) continue
      try {
        const decrypted = IdentityCryptoService.decrypt(account.mobile_number_enc)
        if (decrypted === cleanMobile) {
          return account as unknown as CitizenAccountRecord
        }
      } catch {
        // Ignore single record decryption failure
      }
    }

    return null
  }

  async upsertAccount(data: UpsertCitizenAccountInput): Promise<CitizenAccountRecord> {
    const account = await db.account.upsert({
      where: { pan_hash: data.pan_hash },
      update: {
        pan_number_enc: data.pan_number_enc ?? undefined,
        mobile_number_enc: data.mobile_number_enc ?? undefined,
        full_name: data.full_name ?? undefined,
        father_husband_name: data.father_husband_name ?? undefined,
        gender: data.gender ?? undefined,
        date_of_birth: data.date_of_birth ?? undefined,
        kyc_status: data.kyc_status,
        status: data.status,
        owner_id: data.owner_id ?? undefined,
        updt_ts: data.updt_ts ?? nowEpoch(),
        updt_by: data.updt_by ?? 'citizen-portal',
      } as any,
      create: {
        pan_hash: data.pan_hash,
        pan_number_enc: data.pan_number_enc ?? null,
        mobile_number_enc: data.mobile_number_enc ?? null,
        full_name: data.full_name || '',
        father_husband_name: data.father_husband_name || null,
        gender: data.gender || null,
        date_of_birth: data.date_of_birth || null,
        kyc_status: data.kyc_status,
        status: data.status,
        owner_id: data.owner_id ?? null,
        updt_by: data.updt_by ?? 'citizen-portal',
      } as any,
    })

    return account as unknown as CitizenAccountRecord
  }

  async recordConsent(data: RecordCitizenConsentInput): Promise<void> {
    await db.consent.create({
      data: {
        citizen_id: data.citizen_id,
        purpose: data.purpose,
        consent_text: data.consent_text,
        ip_address: data.ip_address ?? undefined,
        user_agent: data.user_agent ?? undefined,
      },
    })
  }

  async findLandOwnerByPanHash(panHash: string): Promise<{ owner_id: string } | null> {
    if (!panHash) return null
    return db.land_owner.findUnique({
      where: { pan_hash: panHash },
      select: { owner_id: true },
    })
  }
}
