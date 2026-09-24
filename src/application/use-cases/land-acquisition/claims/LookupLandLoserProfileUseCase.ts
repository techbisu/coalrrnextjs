import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { db } from '@/lib/db'
import { createHash } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export interface LookupLandLoserDTO {
  authType: 'pan' | 'aadhaar' | 'epic'
  identifier: string
}

export class LookupLandLoserProfileUseCase implements IUseCase<LookupLandLoserDTO, any> {
  async execute(req: LookupLandLoserDTO): Promise<Result<any>> {
    try {
      if (!req.identifier) {
        return Fail('Identifier is required')
      }

      let profile: any = null

      if (req.authType === 'pan') {
        const citizen_id_hash = createHash('sha256').update(`PAN:${req.identifier.trim().toUpperCase()}`).digest('hex').slice(0, 16)
        profile = await db.land_loser_master.findUnique({
          where: { citizen_id_hash },
        })
      } else if (req.authType === 'aadhaar') {
        const citizen_id_hash = createHash('sha256').update(req.identifier.trim()).digest('hex').slice(0, 16)
        profile = await db.land_loser_master.findUnique({
          where: { citizen_id_hash },
        })
      } else {
        const targetEpic = req.identifier.trim().toUpperCase()
        const allLosers = await db.land_loser_master.findMany({
          where: { epic_no_enc: { not: null } },
        })
        profile = allLosers.find((l: any) => {
          const decEpic = IdentityCryptoService.decrypt(l.epic_no_enc)?.trim().toUpperCase()
          return decEpic === targetEpic
        }) || null
      }

      if (!profile) {
        return Ok({ exists: false })
      }

      let date_of_birth = (profile as any).date_of_birth || ''
      let village_lgd = (profile as any).village_lgd || ''
      let state_lgd = (profile as any).state_lgd || ''
      let district_lgd = (profile as any).district_lgd || ''
      let block_lgd = (profile as any).block_lgd || ''
      let pincode = (profile as any).pincode || ''

      const priorClaim = await db.form_i_claim.findFirst({
        where: { citizen_id_hash: profile.citizen_id_hash },
        orderBy: { entry_ts: 'desc' },
      })
      if (priorClaim) {
        const decls = Array.isArray(priorClaim.statutory_declarations)
          ? (priorClaim.statutory_declarations as any[])
          : []
        const metaDecl = decls.find(
          (d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd
        )
        if (metaDecl) {
          date_of_birth = date_of_birth || metaDecl.date_of_birth || ''
          village_lgd = village_lgd || metaDecl.village_lgd || ''
          state_lgd = state_lgd || metaDecl.state_lgd || ''
          district_lgd = district_lgd || metaDecl.district_lgd || ''
          block_lgd = block_lgd || metaDecl.block_lgd || ''
          pincode = pincode || metaDecl.pincode || ''
        }
      }

      const epic_no = IdentityCryptoService.decrypt(profile.epic_no_enc) || ''
      const pan_number = IdentityCryptoService.decrypt(profile.pan_number_enc) || ''

      return Ok({
        exists: true,
        profile: {
          citizen_id_hash: profile.citizen_id_hash,
          epic_no,
          pan_number,
          full_name: profile.full_name,
          father_husband_name: profile.father_husband_name,
          present_address: profile.present_address,
          permanent_address: profile.permanent_address,
          occupation: profile.occupation,
          gender: profile.gender,
          date_of_birth,
          village_lgd,
          state_lgd,
          district_lgd,
          block_lgd,
          pincode,
          nationality: profile.nationality,
          religion: profile.religion,
          caste_category: profile.caste_category,
          primary_mobile_no: profile.primary_mobile_no,
          bank_name: profile.bank_name,
          bank_branch: profile.bank_branch,
          bank_account_number: profile.bank_account_number,
          bank_ifsc: profile.bank_ifsc,
          photo_doc_id: profile.photo_doc_id,
        },
      })
    } catch (error: any) {
      return Fail(error.message || 'Failed to lookup Land Loser profile')
    }
  }
}
