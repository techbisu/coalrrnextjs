import { db } from '@/lib/db'
import {
  ILandOwnerRepository,
  LandOwnerProfileData,
  SyncClaimantParams,
  SyncClaimantResult,
  LandLoserLookupResult,
} from '@/modules/land-acquisition/interfaces/ILandOwnerRepository'
import { randomUUID, createHash } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export class PrismaLandOwnerRepository implements ILandOwnerRepository {
  async findById(ownerId: string): Promise<any | null> {
    return db.land_owner.findUnique({
      where: { owner_id: ownerId },
    })
  }

  async findByPanHash(panHash: string): Promise<any | null> {
    if (!panHash) return null
    return db.land_owner.findFirst({
      where: { pan_hash: panHash },
    })
  }

  async create(data: any): Promise<any> {
    return db.land_owner.create({ data })
  }

  async update(ownerId: string, data: any): Promise<any> {
    return db.land_owner.update({
      where: { owner_id: ownerId },
      data,
    })
  }

  async upsertVerifiedDemographics(panHash: string, data: LandOwnerProfileData, actor: string): Promise<any> {
    const existing = await this.findByPanHash(panHash)
    const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

    if (existing) {
      return db.land_owner.update({
        where: { owner_id: existing.owner_id },
        data: {
          full_name: data.full_name || existing.full_name,
          pan_last4: data.pan_last4 ?? existing.pan_last4,
          nationality: data.nationality ?? existing.nationality,
          religion: data.religion ?? existing.religion,
          caste_category: data.caste_category ?? existing.caste_category,
          occupation: data.occupation ?? existing.occupation,
          present_address: data.present_address ?? existing.present_address,
          permanent_address: data.permanent_address ?? existing.permanent_address,
          state_lgd: data.state_lgd ? BigInt(data.state_lgd) : existing.state_lgd,
          district_lgd: data.district_lgd ? BigInt(data.district_lgd) : existing.district_lgd,
          block_lgd: data.block_lgd ? BigInt(data.block_lgd) : existing.block_lgd,
          village_lgd: data.village_lgd ? BigInt(data.village_lgd) : existing.village_lgd,
          pincode: data.pincode ?? existing.pincode,
          updt_by: actor,
          updt_ts: nowEpoch,
        },
      })
    } else {
      const newOwnerId = randomUUID()
      const ownerCode = `LO-${data.pan_last4 || 'XXXX'}-${newOwnerId.slice(0, 8).toUpperCase()}`
      return db.land_owner.create({
        data: {
          owner_id: newOwnerId,
          pan_hash: panHash,
          pan_last4: data.pan_last4 || null,
          full_name: data.full_name || 'Land Owner',
          owner_type: 'PERSON',
          owner_code: ownerCode,
          nationality: data.nationality ?? 'Indian',
          religion: data.religion ?? null,
          caste_category: data.caste_category ?? null,
          occupation: data.occupation ?? null,
          present_address: data.present_address ?? null,
          permanent_address: data.permanent_address ?? null,
          state_lgd: data.state_lgd ? BigInt(data.state_lgd) : null,
          district_lgd: data.district_lgd ? BigInt(data.district_lgd) : null,
          block_lgd: data.block_lgd ? BigInt(data.block_lgd) : null,
          village_lgd: data.village_lgd ? BigInt(data.village_lgd) : null,
          pincode: data.pincode ?? null,
          entry_by: actor,
          entry_ts: nowEpoch,
        },
      })
    }
  }

  async syncVerifiedClaimant(params: SyncClaimantParams): Promise<SyncClaimantResult> {
    const { claimId, actor } = params

    return db.$transaction(async (tx) => {
      const claim = await tx.form_i_claim.findUnique({
        where: { id: claimId },
      })

      if (!claim) {
        throw new Error(`Claim ${claimId} not found`)
      }

      const panHash = claim.citizen_id_hash
      if (!panHash) {
        throw new Error('Cannot sync to master.land_owner without a verified PAN hash')
      }

      const citizenAcc = await tx.account.findFirst({
        where: {
          OR: [
            { pan_hash: panHash },
            ...(claim.citizen_id ? [{ id: claim.citizen_id }] : []),
          ],
        },
      })

      const panLast4 = panHash.length >= 4 ? panHash.slice(-4).toUpperCase() : 'XXXX'
      const claimantFullName = (claim.claimant_name || citizenAcc?.full_name || 'Land Owner').trim().slice(0, 200)
      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      // Upsert master.land_owner
      const existing = await tx.land_owner.findFirst({
        where: { pan_hash: panHash },
      })

      let ownerRecord: any
      if (existing) {
        ownerRecord = await tx.land_owner.update({
          where: { owner_id: existing.owner_id },
          data: {
            full_name: claimantFullName,
            pan_last4: panLast4,
            nationality: claim.nationality || existing.nationality || 'Indian',
            religion: claim.religion ?? existing.religion,
            caste_category: claim.caste_category ?? existing.caste_category,
            occupation: claim.occupation ?? existing.occupation,
            present_address: claim.present_address ?? existing.present_address,
            permanent_address: claim.permanent_address ?? existing.permanent_address,
            state_lgd: claim.state_lgd ? BigInt(claim.state_lgd) : existing.state_lgd,
            district_lgd: claim.district_lgd ? BigInt(claim.district_lgd) : existing.district_lgd,
            block_lgd: claim.block_lgd ? BigInt(claim.block_lgd) : existing.block_lgd,
            village_lgd: claim.village_lgd ? BigInt(claim.village_lgd) : existing.village_lgd,
            pincode: claim.pincode ?? existing.pincode,
            updt_by: actor,
            updt_ts: nowEpoch,
          },
        })
      } else {
        const newOwnerId = randomUUID()
        const ownerCode = `LO-${panLast4}-${newOwnerId.slice(0, 8).toUpperCase()}`
        ownerRecord = await tx.land_owner.create({
          data: {
            owner_id: newOwnerId,
            pan_hash: panHash,
            pan_last4: panLast4,
            full_name: claimantFullName,
            owner_type: 'PERSON',
            owner_code: ownerCode,
            nationality: claim.nationality || 'Indian',
            religion: claim.religion || null,
            caste_category: claim.caste_category || null,
            occupation: claim.occupation || null,
            present_address: claim.present_address || null,
            permanent_address: claim.permanent_address || null,
            state_lgd: claim.state_lgd ? BigInt(claim.state_lgd) : null,
            district_lgd: claim.district_lgd ? BigInt(claim.district_lgd) : null,
            block_lgd: claim.block_lgd ? BigInt(claim.block_lgd) : null,
            village_lgd: claim.village_lgd ? BigInt(claim.village_lgd) : null,
            pincode: claim.pincode || null,
            entry_by: actor,
            entry_ts: nowEpoch,
          },
        })
      }

      const ownerId = ownerRecord.owner_id

      // Link owner_id on claims.form_i_claim
      await tx.form_i_claim.update({
        where: { id: claim.id },
        data: {
          owner_id: ownerId,
          updt_by: actor,
          updt_ts: new Date(),
        },
      })

      // Link owner_id on citizen.account
      if (citizenAcc) {
        await tx.account.update({
          where: { id: citizenAcc.id },
          data: {
            owner_id: ownerId,
            updt_ts: nowEpoch,
            updt_by: actor,
          },
        })
      } else {
        await tx.account.updateMany({
          where: { pan_hash: panHash },
          data: {
            owner_id: ownerId,
            updt_ts: nowEpoch,
            updt_by: actor,
          },
        })
      }

      // Upsert public.bank_account
      const rawAccNo = (claim.bank_account_number || '').trim()
      if (rawAccNo && claim.bank_ifsc) {
        const maskAcc = rawAccNo.length > 4 ? `XXXX-XXXX-${rawAccNo.slice(-4)}` : `XXXX-${rawAccNo}`
        const encToken = IdentityCryptoService.encrypt(rawAccNo) || rawAccNo
        const accEncBuffer = Buffer.from(encToken, 'utf-8')

        const existingBank = await tx.bank_account.findFirst({
          where: {
            pan_hash: panHash,
            account_number_mask: maskAcc,
          },
        })

        if (!existingBank) {
          await tx.bank_account.create({
            data: {
              pan_hash: panHash,
              pan_last4: panLast4,
              account_number_enc: accEncBuffer,
              account_number_mask: maskAcc,
              account_holder_name: claimantFullName.slice(0, 255),
              ifsc_code: claim.bank_ifsc.slice(0, 11),
              bank_name: claim.bank_name || null,
              branch_name: claim.bank_branch || null,
              account_type: 'SAVINGS',
              source: 'CLAIM_VERIFIED',
              is_verified: true,
              verified_ts: nowEpoch,
              verified_by: actor,
            },
          })
        } else {
          await tx.bank_account.update({
            where: { account_id: existingBank.account_id },
            data: {
              is_verified: true,
              verified_ts: nowEpoch,
              verified_by: actor,
              bank_name: claim.bank_name || existingBank.bank_name,
              branch_name: claim.bank_branch || existingBank.branch_name,
            },
          })
        }
      }

      return {
        owner_id: ownerId,
        owner_code: ownerRecord.owner_code,
        synced: true,
      }
    })
  }

  async lookupProfileByIdentifier(authType: 'pan' | 'aadhaar' | 'epic', identifier: string): Promise<LandLoserLookupResult> {
    let citizen_id_hash = ''
    let landOwner: any = null
    let citizenAccount: any = null

    if (authType === 'pan') {
      const panClean = identifier.trim().toUpperCase()
      const hashedPan = IdentityCryptoService.hashPAN(panClean) || ''
      citizen_id_hash = hashedPan

      citizenAccount = await db.account.findFirst({
        where: {
          OR: [
            { pan_hash: hashedPan },
            ...(hashedPan ? [{ pan_hash: { endsWith: panClean.slice(-4) } }] : []),
          ],
        },
      })

      landOwner = await db.land_owner.findFirst({
        where: {
          OR: [
            { pan_hash: hashedPan },
            { pan_last4: panClean.slice(-4) },
          ],
        },
      })
    } else if (authType === 'aadhaar') {
      citizen_id_hash = createHash('sha256').update(identifier.trim()).digest('hex')
      landOwner = await db.land_owner.findFirst({
        where: { pan_hash: citizen_id_hash },
      })
    } else {
      citizen_id_hash = createHash('sha256').update(`EPIC:${identifier.trim().toUpperCase()}`).digest('hex')
      landOwner = null
    }

    const priorClaim = await db.form_i_claim.findFirst({
      where: {
        OR: [
          ...(citizen_id_hash ? [{ citizen_id_hash }] : []),
          ...(landOwner?.pan_hash ? [{ citizen_id_hash: landOwner.pan_hash }] : []),
          ...(citizenAccount?.pan_hash ? [{ citizen_id_hash: citizenAccount.pan_hash }] : []),
        ],
      },
      orderBy: { entry_ts: 'desc' },
    })

    if (!landOwner && !priorClaim && !citizenAccount) {
      return { exists: false }
    }

    let date_of_birth = citizenAccount?.date_of_birth || ''
    let gender = citizenAccount?.gender || ''
    let father_husband_name = citizenAccount?.father_husband_name || ''
    let primary_mobile_no = ''
    if (citizenAccount?.mobile_number_enc) {
      try {
        primary_mobile_no = IdentityCryptoService.decrypt(citizenAccount.mobile_number_enc) || ''
      } catch {}
    }
    let village_lgd = ''
    let state_lgd = ''
    let district_lgd = ''
    let block_lgd = ''
    let pincode = ''

    if (priorClaim) {
      const decls = Array.isArray(priorClaim.statutory_declarations)
        ? (priorClaim.statutory_declarations as any[])
        : []
      const metaDecl = decls.find(
        (d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd
      )
      if (metaDecl) {
        date_of_birth = metaDecl.date_of_birth || ''
        village_lgd = metaDecl.village_lgd || ''
        state_lgd = metaDecl.state_lgd || ''
        district_lgd = metaDecl.district_lgd || ''
        block_lgd = metaDecl.block_lgd || ''
        pincode = metaDecl.pincode || ''
      }
    }

    const bankAcc = (citizen_id_hash || landOwner?.pan_hash)
      ? await db.bank_account.findFirst({
          where: {
            pan_hash: citizen_id_hash || landOwner?.pan_hash,
            is_verified: true,
          },
          orderBy: { verified_ts: 'desc' },
        })
      : null

    const c = (priorClaim || {}) as any
    return {
      exists: true,
      profile: {
        citizen_id_hash: citizen_id_hash || landOwner?.pan_hash || priorClaim?.citizen_id_hash || '',
        epic_no: c.epic_no || '',
        pan_number: authType === 'pan' ? identifier.trim().toUpperCase() : (c.pan_number || ''),
        full_name: citizenAccount?.full_name || landOwner?.full_name || c.claimant_name || '',
        father_husband_name: father_husband_name || c.father_husband_name || '',
        present_address: landOwner?.present_address || c.present_address || '',
        permanent_address: landOwner?.permanent_address || c.permanent_address || '',
        occupation: landOwner?.occupation || c.occupation || '',
        gender: gender || c.gender || '',
        date_of_birth: date_of_birth || c.date_of_birth || '',
        village_lgd: landOwner?.village_lgd ? String(landOwner.village_lgd) : (c.village_lgd || village_lgd),
        state_lgd: landOwner?.state_lgd ? String(landOwner.state_lgd) : (c.state_lgd || state_lgd),
        district_lgd: landOwner?.district_lgd ? String(landOwner.district_lgd) : (c.district_lgd || district_lgd),
        block_lgd: landOwner?.block_lgd ? String(landOwner.block_lgd) : (c.block_lgd || block_lgd),
        pincode: landOwner?.pincode || c.pincode || pincode,
        nationality: landOwner?.nationality || c.nationality || 'Indian',
        religion: landOwner?.religion || c.religion || '',
        caste_category: landOwner?.caste_category || c.caste_category || '',
        primary_mobile_no: primary_mobile_no || c.primary_mobile_no || '',
        bank_name: bankAcc?.bank_name || c.bank_name || priorClaim?.bank_name || '',
        bank_branch: bankAcc?.branch_name || c.bank_branch || '',
        bank_account_number: bankAcc?.account_number_mask || c.bank_account_number || priorClaim?.bank_account_number || '',
        bank_ifsc: bankAcc?.ifsc_code || c.bank_ifsc || priorClaim?.bank_ifsc || '',
        photo_doc_id: c.photo_doc_id || '',
      },
    }
  }
}

