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

      let citizen_id_hash = ''
      let landOwner: any = null
      let citizenAccount: any = null

      if (req.authType === 'pan') {
        const panClean = req.identifier.trim().toUpperCase()
        const hashedPan = IdentityCryptoService.hashPAN(panClean) || ''
        citizen_id_hash = hashedPan
        
        // 1. Check citizen.account first
        citizenAccount = await db.account.findFirst({
          where: {
            OR: [
              { pan_hash: hashedPan },
              ...(hashedPan ? [{ pan_hash: { endsWith: panClean.slice(-4) } }] : []),
            ],
          },
        })

        // 2. Check master.land_owner
        landOwner = await db.land_owner.findFirst({
          where: {
            OR: [
              { pan_hash: hashedPan },
              { pan_last4: panClean.slice(-4) },
            ],
          },
        })
      } else if (req.authType === 'aadhaar') {
        citizen_id_hash = createHash('sha256').update(req.identifier.trim()).digest('hex')
        landOwner = await db.land_owner.findFirst({
          where: { pan_hash: citizen_id_hash },
        })
      } else {
        citizen_id_hash = createHash('sha256').update(`EPIC:${req.identifier.trim().toUpperCase()}`).digest('hex')
        landOwner = null
      }

      // Check prior claim for full demographic metadata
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
        return Ok({ exists: false })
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

      const c = (priorClaim || {}) as any
      return Ok({
        exists: true,
        profile: {
          citizen_id_hash: citizen_id_hash || landOwner?.pan_hash || priorClaim?.citizen_id_hash || '',
          epic_no: c.epic_no || '',
          pan_number: req.authType === 'pan' ? req.identifier.trim().toUpperCase() : (c.pan_number || ''),
          full_name: citizenAccount?.full_name || landOwner?.full_name || c.claimant_name || '',
          father_husband_name: father_husband_name || c.father_husband_name || '',
          present_address: c.present_address || '',
          permanent_address: c.permanent_address || '',
          occupation: c.occupation || '',
          gender: gender || c.gender || '',
          date_of_birth: date_of_birth || c.date_of_birth || '',
          village_lgd: c.village_lgd || village_lgd,
          state_lgd: c.state_lgd || state_lgd,
          district_lgd: c.district_lgd || district_lgd,
          block_lgd: c.block_lgd || block_lgd,
          pincode: c.pincode || pincode,
          nationality: c.nationality || 'Indian',
          religion: c.religion || '',
          caste_category: c.caste_category || '',
          primary_mobile_no: primary_mobile_no || c.primary_mobile_no || '',
          bank_name: c.bank_name || priorClaim?.bank_account_number || '',
          bank_branch: c.bank_branch || '',
          bank_account_number: c.bank_account_number || priorClaim?.bank_account_number || '',
          bank_ifsc: c.bank_ifsc || priorClaim?.bank_ifsc || '',
          photo_doc_id: c.photo_doc_id || '',
        },
      })
    } catch (error: any) {
      return Fail(error.message || 'Failed to lookup Land Loser profile')
    }
  }
}
