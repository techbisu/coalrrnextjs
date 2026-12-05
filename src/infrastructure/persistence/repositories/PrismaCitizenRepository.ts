import { db } from '@/lib/db'
import {
  ICitizenRepository,
  CitizenAccountRecord,
  CitizenSessionRecord,
  CreateCitizenSessionInput,
  UpsertCitizenAccountInput,
  RecordCitizenConsentInput,
  CitizenConsentRecord,
  CitizenClaimBankSummary,
  CitizenActiveProceedingsResult,
} from '@/domain/repositories/ICitizenRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { nowEpoch } from '@/shared/utils/epoch'
import { CLAIM_INACTIVE_STATES } from '@/core/config/claims.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'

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
    const normalizedMobile = cleanMobile.slice(-10)

    const mobileHash = IdentityCryptoService.hashMobile(normalizedMobile)

    // 1. O(1) Fast-Path: Query blind-index mobile_hash directly via SQL index (idx_ca_mobile_hash)
    if (mobileHash) {
      try {
        const rows = await db.$queryRaw<Array<CitizenAccountRecord>>`
          SELECT id, owner_id, pan_hash, full_name, kyc_status, status,
                 consent_file_id, pan_number_enc, mobile_number_enc,
                 mobile_hash, date_of_birth, father_husband_name, gender
          FROM citizen.account
          WHERE mobile_hash = ${mobileHash}
            AND status = 'ACTIVE'
          LIMIT 1
        `
        if (rows && rows.length > 0) {
          return rows[0] as CitizenAccountRecord
        }
      } catch {
        // Safe fallback: physical schema does not have mobile_hash column yet
      }
    }

    // 2. Backward compatibility fallback: In-memory scan for pre-migration state or unbackfilled accounts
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
        if (decrypted && decrypted.replace(/\D/g, '').slice(-10) === normalizedMobile) {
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

    // If mobile_hash is available, synchronize it to citizen.account (non-blocking if column doesn't exist yet)
    if (data.mobile_hash) {
      try {
        await db.$executeRaw`
          UPDATE citizen.account
          SET mobile_hash = ${data.mobile_hash}
          WHERE id = ${account.id}::uuid
        `
      } catch {
        // Safe: column may not exist yet prior to manual database migration
      }
    }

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

  async findConsentsByCitizenId(citizenId: string): Promise<CitizenConsentRecord[]> {
    if (!citizenId) return []
    const rows = await db.consent.findMany({
      where: { citizen_id: citizenId },
      orderBy: { granted_at: 'desc' },
    })
    return rows as unknown as CitizenConsentRecord[]
  }

  async findLatestClaimBankDetails(
    citizenId: string,
    panHash?: string | null
  ): Promise<CitizenClaimBankSummary | null> {
    if (!citizenId && !panHash) return null
    const orConditions: Array<Record<string, unknown>> = []
    if (citizenId) orConditions.push({ citizen_id: citizenId })
    if (panHash) orConditions.push({ citizen_id_hash: panHash })

    const claim = await db.form_i_claim.findFirst({
      where: { OR: orConditions },
      orderBy: { entry_ts: 'desc' },
      select: {
        bank_name: true,
        bank_branch: true,
        bank_account_number: true,
        bank_ifsc: true,
      },
    })
    return claim as CitizenClaimBankSummary | null
  }

  async hasActiveProceedings(params: {
    citizenId: string
    panHash?: string | null
    ownerId?: string | null
  }): Promise<CitizenActiveProceedingsResult> {
    const claimOwnerOr: Array<Record<string, unknown>> = [
      { citizen_id: params.citizenId },
      { entry_by: params.citizenId },
    ]
    if (params.panHash) claimOwnerOr.push({ citizen_id_hash: params.panHash })
    if (params.ownerId) claimOwnerOr.push({ owner_id: params.ownerId })

    const activeClaim =
      typeof db.form_i_claim?.findFirst === 'function'
        ? await db.form_i_claim.findFirst({
            where: {
              OR: claimOwnerOr,
              AND: [
                {
                  OR: [
                    { state: null },
                    { state: { notIn: [...CLAIM_INACTIVE_STATES] } },
                  ],
                },
              ],
            },
            select: { id: true },
          })
        : null

    let hasActiveEmployment = false
    const empOr: Array<Record<string, unknown>> = []
    if (params.panHash) empOr.push({ nominee_pan_hash: params.panHash })
    if (params.ownerId) empOr.push({ nominee_owner_id: params.ownerId })

    if (empOr.length > 0 && typeof db.application?.findFirst === 'function') {
      const activeEmp = await db.application.findFirst({
        where: {
          OR: empOr,
          state: {
            notIn: [EMPLOYMENT_STATES.APPOINTED, EMPLOYMENT_STATES.REJECTED],
          },
        },
        select: { application_id: true },
      })
      hasActiveEmployment = Boolean(activeEmp)
    }

    return {
      hasActiveClaims: Boolean(activeClaim),
      hasActiveEmployment,
    }
  }

  async withdrawConsents(citizenId: string): Promise<number> {
    if (!citizenId) return 0
    const res = await db.consent.deleteMany({
      where: { citizen_id: citizenId },
    })
    return res.count ?? 0
  }

  async isMobileHashRegisteredToOther(
    mobileHash: string,
    excludeCitizenId: string
  ): Promise<boolean> {
    if (!mobileHash) return false
    const existing = await db.account.findFirst({
      where: {
        mobile_hash: mobileHash,
        id: { not: excludeCitizenId },
      },
      select: { id: true },
    })
    return Boolean(existing)
  }

  async updateAccountMobile(params: {
    citizenId: string
    mobileNumberEnc: string
    mobileHash: string
    updtBy?: string
  }): Promise<void> {
    await db.account.update({
      where: { id: params.citizenId },
      data: {
        mobile_number_enc: params.mobileNumberEnc,
        mobile_hash: params.mobileHash,
        updt_ts: nowEpoch(),
        updt_by: params.updtBy ?? 'citizen-profile-self',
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

  async countUnreadNotifications(params: {
    citizenId: string
    panHash?: string | null
    mobile?: string | null
  }): Promise<number> {
    if (!params.citizenId || typeof db.notification_log?.count !== 'function') return 0
    const orConditions: Array<Record<string, unknown>> = [{ recipient_id: params.citizenId }]
    if (params.panHash) orConditions.push({ recipient_contact: params.panHash })
    if (params.mobile) orConditions.push({ recipient_contact: params.mobile })

    return db.notification_log.count({
      where: {
        OR: orConditions,
        status: { not: 'READ' },
      },
    })
  }

  async findNomineePoolsForCitizen(params: {
    panHash: string
    ownerId?: string | null
  }): Promise<any[]> {
    const orPoolConditions: Array<Record<string, unknown>> = [{ nominee_pan_hash: params.panHash }]
    if (params.ownerId) {
      orPoolConditions.push({ owner_id: params.ownerId })
      orPoolConditions.push({ nominee_pool_contribution: { some: { owner_id: params.ownerId } } })
    }

    return db.employment_nominee_pool.findMany({
      where: { OR: orPoolConditions },
      include: {
        project: { select: { projCd: true, projNm: true } },
        land_owner: { select: { full_name: true, pan_last4: true } },
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
      },
      orderBy: { entry_ts: 'desc' },
    })
  }

  async findEmploymentApplicationsByPanHash(panHash: string): Promise<any[]> {
    if (!panHash) return []
    return db.application.findMany({
      where: { nominee_pan_hash: panHash },
      include: {
        project: { select: { projCd: true, projNm: true } },
        nominee_pool: {
          include: {
            land_owner: { select: { full_name: true, pan_last4: true } },
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })
  }

  async findSignedFormAAttachmentsByPoolIds(
    poolIds: string[]
  ): Promise<Array<{ entity_id: string; file_id: string }>> {
    if (poolIds.length === 0 || typeof db.file_attachment?.findMany !== 'function') return []
    return db.file_attachment.findMany({
      where: {
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
        entity_id: { in: poolIds },
      },
      select: { entity_id: true, file_id: true },
    })
  }
}
