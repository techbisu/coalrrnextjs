// POST /api/claims/[id]/approve-claim — Approve Form-I claim & synchronize bank details, land_owner, and owner_id
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
<<<<<<< HEAD
import { approveClaimUseCase } from '@/infrastructure/di/Container'
=======
import { db } from '@/lib/db'
>>>>>>> origin/biswajit
import { authorizeApi } from '@/core/authorization/middleware/authorize'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('claim.legal_scrutiny');
    if (!auth.success) return auth.response;

    const { id } = await ctx.params

    if (!id) {
      return badRequest('Claim ID is required')
    }

<<<<<<< HEAD
    const auth = await authorizeApi(['claim.approve', 'claim.certify', 'claim.edit', '*']).catch(() => null)
    const user = auth && 'user' in auth ? auth.user : null
    const approvedBy = user?.name || user?.email || 'ECL_LEGAL_LAWYER'

    const result = await approveClaimUseCase.execute({
      claim_id: id,
      approved_by: approvedBy,
=======
    // Check all plots associated with this claim
    const plots = await db.form_i_claim_plot.findMany({
      where: { form_i_claim_id: id },
>>>>>>> origin/biswajit
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

<<<<<<< HEAD
    return ok(result.value)
  } catch (e) {
=======
    // Update form_i_claim overall status via Prisma Client (mapped to claims.form_i_claim)
    await db.form_i_claim.update({
      where: { id },
      data: {
        ecl_approval_status: 'APPROVED',
        ecl_approved_at: new Date(),
        ecl_approved_by: auth.user.email || auth.user.name || 'ECL_LEGAL_LAWYER',
        state: 'APPROVED',
        updt_ts: new Date(),
      },
    })

    return ok({ success: true, claim_id: id, ecl_approval_status: 'APPROVED' })
  } catch (e: any) {
    console.error('[ApproveClaimAPI] Error approving Form-I claim:', e)
    if (e?.code === 'P2025') {
      return badRequest('Claim record not found')
    }
    if (e?.message && (/column.*does not exist/i.test(e.message) || /ecl_/i.test(e.message))) {
      return serverError(
        'Database schema out of date: required columns (ecl_approval_status, ecl_approved_at, ecl_approved_by) are missing. Run: npx prisma migrate deploy'
      )
    }
>>>>>>> origin/biswajit
    return serverError('Failed to approve Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
