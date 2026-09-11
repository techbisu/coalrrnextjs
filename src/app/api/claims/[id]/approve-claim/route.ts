// POST /api/claims/[id]/approve-claim — Update overall ECL claim approval status in claims.form_i_claim
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params

    if (!id) {
      return badRequest('Claim ID is required')
    }

    // Check all plots associated with this claim
    const plots = await db.form_i_claim_plot.findMany({
      where: { form_i_claim_id: id },
    })

    const unapprovedPlots = plots.filter((p) => p.title_approval_status !== 'APPROVED')
    if (unapprovedPlots.length > 0) {
      return badRequest(`Cannot approve claim: ${unapprovedPlots.length} plot(s) are not yet title-approved.`)
    }

    // Update form_i_claim overall status (claims schema, per M33)
    const updatedClaim = await db.form_i_claim.update({
      where: { id },
      data: {
        ecl_approval_status: 'APPROVED',
        ecl_approved_at: new Date(),
        ecl_approved_by: 'ECL_LEGAL_LAWYER',
        status: 'APPROVED',
        updt_ts: new Date(),
      },
      include: {
        citizen: true,
        owner: true,
      },
    })

    // SSoT Bank Account Promotion: Create / Update public.bank_account on approval
    const panHash = updatedClaim.citizen?.pan_hash || updatedClaim.owner?.pan_hash
    if (panHash && updatedClaim.bank_account_number && updatedClaim.bank_ifsc) {
      const plainAcc = String(updatedClaim.bank_account_number).trim()
      const plainIfsc = String(updatedClaim.bank_ifsc).trim().toUpperCase()

      // Reset any existing primary for this PAN hash
      await db.bank_account.updateMany({
        where: { pan_hash: panHash, is_primary: true },
        data: { is_primary: false },
      }).catch(() => {})

      // Insert verified bank account into SSoT master
      await db.bank_account.create({
        data: {
          pan_hash: panHash,
          bank_name: updatedClaim.bank_name || null,
          branch: updatedClaim.bank_branch || null,
          account_number_enc: plainAcc,
          ifsc_enc: plainIfsc,
          passbook_doc_id: updatedClaim.passbook_doc_id || null,
          is_primary: true,
          verified: true,
          verified_by: 'ECL_LEGAL_LAWYER',
          verified_ts: BigInt(Math.floor(Date.now() / 1000)),
          source: 'FORM_I_VERIFIED',
          status: 'ACTIVE',
        },
      }).catch((err) => {
        console.error('Failed to create verified bank_account on claim approval:', err)
      })
    }

    // SSoT Land Owner Promotion: Upsert master.land_owner with verified claim details
    if (panHash) {
      const citizenId = updatedClaim.citizen_id || updatedClaim.citizen?.id || null
      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      const ownerRecord = await db.land_owner.upsert({
        where: { pan_hash: panHash },
        update: {
          citizen_id: citizenId,
          present_address: updatedClaim.present_address || undefined,
          permanent_address: updatedClaim.permanent_address || undefined,
          occupation: updatedClaim.occupation || undefined,
          photo_doc_id: updatedClaim.photo_doc_id || undefined,
          epic_no_enc: updatedClaim.epic_no_enc || undefined,
          nationality: updatedClaim.nationality || 'Indian',
          religion: updatedClaim.religion || undefined,
          caste_category: updatedClaim.caste_category || undefined,
          state_lgd: updatedClaim.state_lgd || undefined,
          district_lgd: updatedClaim.district_lgd || undefined,
          block_lgd: updatedClaim.block_lgd || undefined,
          village_lgd: updatedClaim.village_lgd || undefined,
          pincode: updatedClaim.pincode || undefined,
          updt_ts: nowEpoch,
          updt_by: 'ECL_LEGAL_LAWYER',
        },
        create: {
          pan_hash: panHash,
          citizen_id: citizenId,
          present_address: updatedClaim.present_address || null,
          permanent_address: updatedClaim.permanent_address || null,
          occupation: updatedClaim.occupation || null,
          photo_doc_id: updatedClaim.photo_doc_id || null,
          epic_no_enc: updatedClaim.epic_no_enc || null,
          nationality: updatedClaim.nationality || 'Indian',
          religion: updatedClaim.religion || null,
          caste_category: updatedClaim.caste_category || null,
          state_lgd: updatedClaim.state_lgd || null,
          district_lgd: updatedClaim.district_lgd || null,
          block_lgd: updatedClaim.block_lgd || null,
          village_lgd: updatedClaim.village_lgd || null,
          pincode: updatedClaim.pincode || null,
          entry_ts: nowEpoch,
          entry_by: 'ECL_LEGAL_LAWYER',
          updt_ts: nowEpoch,
          updt_by: 'ECL_LEGAL_LAWYER',
        },
      }).catch((err) => {
        console.error('Failed to upsert master.land_owner on claim approval:', err)
        return null
      })

      // Link owner_id to form_i_claim and citizen.account (SSoT synchronization)
      if (ownerRecord) {
        if (updatedClaim.owner_id !== ownerRecord.owner_id) {
          await db.form_i_claim.update({
            where: { id },
            data: { owner_id: ownerRecord.owner_id },
          }).catch(() => {})
        }

        // Update citizen_account owner_id by citizenId or pan_hash
        if (citizenId) {
          await db.citizen_account.update({
            where: { id: citizenId },
            data: { owner_id: ownerRecord.owner_id },
          }).catch(() => {})
        } else {
          await db.citizen_account.updateMany({
            where: { pan_hash: panHash },
            data: { owner_id: ownerRecord.owner_id },
          }).catch(() => {})
        }
      }
    }

    return ok({ success: true, claim_id: id, ecl_approval_status: 'APPROVED' })
  } catch (e) {
    return serverError('Failed to approve Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
