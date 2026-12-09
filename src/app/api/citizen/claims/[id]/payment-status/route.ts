// GET /api/citizen/claims/[id]/payment-status — Individual claim disbursement status
import { ok, notFound, unauthorized, forbidden, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole, isPrivileged, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { parseTimestamp } from '@/shared/utils/epoch'
import { isPaymentEligibleClaimState, isPublishedPayrollAwardState } from '@/shared/utils/claim.utils'

type MappedDisbursementStatus = 'PENDING' | 'APPROVED' | 'RELEASED' | 'SETTLED' | 'PAID'

type Ctx = { params: Promise<{ id: string }> }

function mapDisbursementStatus(orderStatus?: string | null, rtgsStatus?: string | null): MappedDisbursementStatus {
  if (!orderStatus) return 'PENDING'
  const s = orderStatus.toUpperCase()
  const r = (rtgsStatus || '').toUpperCase()

  if (s === 'RECONCILED' || s === 'SETTLED') return 'SETTLED'
  if (s === 'PAID' || r === 'SUCCESS' || r === 'SETTLED') return 'PAID'
  if (s === 'EXECUTED' || s === 'RELEASED') return 'RELEASED'
  if (s === 'APPROVED') return 'APPROVED'
  return 'PENDING'
}

function toIso(ts: unknown): string | null {
  const ms = parseTimestamp(ts)
  return ms ? new Date(ms).toISOString() : null
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    if (!id) return notFound('Claim not found')

    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)

    const isStaff = empUser && (isPrivileged(empUser) || hasPermission(empUser, 'disbursement.view') || hasPermission(empUser, 'claim.view'))
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen && !isStaff) {
      return unauthorized('Authentication required to view payment status')
    }

    const claim = await db.form_i_claim.findUnique({
      where: { id },
      include: {
        compensation_payroll_line: {
          include: {
            compensation_payroll: {
              select: { state: true, award_no: true },
            },
          },
        },
      },
    })

    if (!claim) {
      return notFound('Claim not found')
    }

    if (activeCitizen) {
      const allowedHashes = new Set<string>()
      const citizenId = (activeCitizen.id || '').toLowerCase().trim()
      let citizenOwnerId = ((activeCitizen as any).owner_id || '').toLowerCase().trim()
      const citizenPanHash = (((activeCitizen as any).pan_hash || (activeCitizen as any).aadhaar_hash || '') as string).toLowerCase().trim()
      let citizenPlainPan = (((activeCitizen as any).pan_number || '') as string).trim().toUpperCase()

      try {
        const acc = await db.account.findUnique({
          where: { id: activeCitizen.id },
          select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
        })
        if (acc) {
          if (acc.owner_id) citizenOwnerId = acc.owner_id.toLowerCase().trim()
          if (acc.pan_number_enc && !citizenPlainPan) {
            citizenPlainPan = (IdentityCryptoService.decrypt(acc.pan_number_enc) || '').trim().toUpperCase()
          }
        }
      } catch {}

      if (citizenPanHash) allowedHashes.add(citizenPanHash)
      if (citizenPlainPan) {
        allowedHashes.add(citizenPlainPan.toLowerCase())
        const canonical = IdentityCryptoService.hashPAN(citizenPlainPan)
        if (canonical) allowedHashes.add(canonical.toLowerCase())
      }

      const cHash = (claim.citizen_id_hash || '').toLowerCase().trim()
      const cCitizenId = (claim.citizen_id || '').toLowerCase().trim()
      const cEntryBy = (claim.entry_by || '').toLowerCase().trim()
      const cOwnerId = (claim.owner_id || '').toLowerCase().trim()

      const isOwner =
        (cHash && allowedHashes.has(cHash)) ||
        (citizenId && (cCitizenId === citizenId || cEntryBy === citizenId)) ||
        (citizenOwnerId && cOwnerId === citizenOwnerId)

      if (!isOwner) {
        return forbidden('Access denied: claim does not belong to authenticated citizen')
      }
    }

    // Find order lines linked specifically to this claim
    const orderLine = await db.order_line.findFirst({
      where: { claim_id: claim.id },
      include: { order: true },
    })

    const order = orderLine?.order || null

    const payrollLines = claim.compensation_payroll_line || []
    const publishedPayrollLines = payrollLines.filter((p: any) =>
      isPublishedPayrollAwardState(p.compensation_payroll?.state)
    )
    const totalPayrollAward = publishedPayrollLines.reduce(
      (sum, p) => sum + (Number(p.total_award) || 0),
      0
    )

    const hasPublishedAward = publishedPayrollLines.length > 0 && totalPayrollAward > 0
    const isAwardedOrEligible = Boolean(order) || (hasPublishedAward && isPaymentEligibleClaimState(claim.state))

    const totalAward = isAwardedOrEligible
      ? Number(order?.total_amount ?? (totalPayrollAward > 0 ? totalPayrollAward : 0))
      : 0

    const disbursementStatus: MappedDisbursementStatus | null = isAwardedOrEligible
      ? mapDisbursementStatus(order?.status, order?.rtgs_status)
      : null

    const rawBankAcct = claim.bank_account_number || ''
    const acctLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''

    const status = {
      claim_id: claim.id,
      claim_code: claim.claim_code,
      total_award: totalAward,
      disbursement_status: disbursementStatus,
      release_date: isAwardedOrEligible ? toIso(order?.executed_ts) : null,
      settlement_date: isAwardedOrEligible ? toIso(order?.reconciled_ts) : null,
      bank_name: claim.bank_name || null,
      account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
      ifsc: claim.bank_ifsc || null,
      reference_number: isAwardedOrEligible ? (order?.order_no || order?.rtgs_urn || null) : null,
    }

    return ok(status)
  } catch (e) {
    return serverError('Failed to load claim payment status', e instanceof Error ? e.message : String(e))
  }
}
