// GET /api/citizen/payment-status — Citizen disbursement & payment status endpoint
import { ok, unauthorized, forbidden, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole, isPrivileged, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { parseTimestamp } from '@/shared/utils/epoch'
import { isPaymentEligibleClaimState, isPublishedPayrollAwardState } from '@/shared/utils/claim.utils'

type MappedDisbursementStatus = 'PENDING' | 'APPROVED' | 'RELEASED' | 'SETTLED' | 'PAID'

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

export async function GET(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = citizen ? null : await getCurrentUser().catch(() => null)

    const isStaff = empUser && (isPrivileged(empUser) || hasPermission(empUser, 'disbursement.view') || hasPermission(empUser, 'claim.view'))
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen && !isStaff) {
      return unauthorized('Authentication required to view payment status')
    }

    const { searchParams } = new URL(req.url)
    const requestedClaimId = searchParams.get('claim_id') || searchParams.get('id')

    let allowedHashes = new Set<string>()
    let citizenId = ''
    let citizenOwnerId = ''

    if (activeCitizen) {
      citizenId = (activeCitizen.id || '').toLowerCase().trim()
      citizenOwnerId = ((activeCitizen as any).owner_id || '').toLowerCase().trim()
      const citizenPanHash = (((activeCitizen as any).pan_hash || (activeCitizen as any).aadhaar_hash || '') as string).toLowerCase().trim()
      let citizenPlainPan = (((activeCitizen as any).pan_number || '') as string).trim().toUpperCase()

      if (!citizen) {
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
      }

      if (citizenPanHash) allowedHashes.add(citizenPanHash)
      if (citizenPlainPan) {
        allowedHashes.add(citizenPlainPan.toLowerCase())
        const canonical = IdentityCryptoService.hashPAN(citizenPlainPan)
        if (canonical) allowedHashes.add(canonical.toLowerCase())
      }
    } else if (isStaff) {
      // Staff querying on behalf
      const qPanHash = searchParams.get('pan_hash')
      const qCitizenId = searchParams.get('citizen_id')
      if (qPanHash) allowedHashes.add(qPanHash.toLowerCase().trim())
      if (qCitizenId) citizenId = qCitizenId.toLowerCase().trim()
    }

    // Build claim filter
    const orConditions: any[] = []
    if (requestedClaimId) {
      orConditions.push({ id: requestedClaimId })
    } else {
      if (allowedHashes.size > 0) {
        orConditions.push({ citizen_id_hash: { in: Array.from(allowedHashes) } })
      }
      if (citizenId) {
        orConditions.push({ citizen_id: citizenId })
        orConditions.push({ entry_by: citizenId })
      }
      if (citizenOwnerId) {
        orConditions.push({ owner_id: citizenOwnerId })
      }
    }

    if (orConditions.length === 0 && !isStaff) {
      return ok([])
    }

    const claims = await db.form_i_claim.findMany({
      where: orConditions.length > 0 ? { OR: orConditions } : {},
      include: {
        compensation_payroll_line: {
          include: {
            compensation_payroll: {
              select: { state: true, award_no: true },
            },
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })

    // If requested a specific claim but user is a citizen, verify ownership
    if (activeCitizen && requestedClaimId) {
      const owned = claims.filter((c) => {
        const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
        const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
        const cOwnerId = (c.owner_id || '').toLowerCase().trim()
        return (
          (cHash && allowedHashes.has(cHash)) ||
          (citizenId && (cCitizenId === citizenId || (c.entry_by || '').toLowerCase().trim() === citizenId)) ||
          (citizenOwnerId && cOwnerId === citizenOwnerId)
        )
      })
      if (owned.length === 0) {
        return forbidden('Access denied: claim does not belong to the authenticated citizen')
      }
    }

    const claimIds = claims.map((c) => c.id)

    // Query disbursement orders and lines linked to these claims
    const [orderLines, orders] = await Promise.all([
      claimIds.length > 0
        ? db.order_line.findMany({
            where: { claim_id: { in: claimIds } },
            include: { order: true },
          })
        : Promise.resolve([]),
      allowedHashes.size > 0 || citizenOwnerId
        ? db.order.findMany({
            where: {
              OR: [
                ...(allowedHashes.size > 0 ? [{ payee_pan_hash: { in: Array.from(allowedHashes) } }] : []),
                ...(citizenOwnerId ? [{ owner_id: citizenOwnerId }] : []),
              ],
            },
            include: { order_line: true },
          })
        : Promise.resolve([]),
    ])

    // Index orders by claim_id
    const orderByClaimId = new Map<string, any>()
    for (const ol of orderLines) {
      if (ol.claim_id && ol.order) {
        orderByClaimId.set(ol.claim_id, ol.order)
      }
    }
    for (const ord of orders) {
      for (const line of ord.order_line || []) {
        if (line.claim_id && !orderByClaimId.has(line.claim_id)) {
          orderByClaimId.set(line.claim_id, ord)
        }
      }
    }

    // Build safe citizen-facing payment status models.
    // Never leak orders from unrelated claims and never emit 'PENDING' ("Payment In Process")
    // before the claim has an approved/published payroll award or a linked disbursement order.
    const statuses = claims.map((claim) => {
      const matchedOrder = orderByClaimId.get(claim.id) || null
      const payrollLines = claim.compensation_payroll_line || []
      const publishedPayrollLines = payrollLines.filter((p: any) =>
        isPublishedPayrollAwardState(p.compensation_payroll?.state)
      )
      const totalPayrollAward = publishedPayrollLines.reduce(
        (sum, p) => sum + (Number(p.total_award) || 0),
        0
      )

      const hasPublishedAward = publishedPayrollLines.length > 0 && totalPayrollAward > 0
      const hasDisbursementOrder = Boolean(matchedOrder)
      const isAwardedOrEligible =
        hasDisbursementOrder || (hasPublishedAward && isPaymentEligibleClaimState(claim.state))

      const totalAward = isAwardedOrEligible
        ? Number(matchedOrder?.total_amount ?? (totalPayrollAward > 0 ? totalPayrollAward : 0))
        : 0

      const disbursementStatus: MappedDisbursementStatus | null = isAwardedOrEligible
        ? mapDisbursementStatus(matchedOrder?.status, matchedOrder?.rtgs_status)
        : null

      const rawBankAcct = claim.bank_account_number || ''
      const acctLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''

      return {
        claim_id: claim.id,
        claim_code: claim.claim_code,
        total_award: totalAward,
        disbursement_status: disbursementStatus,
        release_date: isAwardedOrEligible ? toIso(matchedOrder?.executed_ts) : null,
        settlement_date: isAwardedOrEligible ? toIso(matchedOrder?.reconciled_ts) : null,
        bank_name: claim.bank_name || null,
        account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        ifsc: claim.bank_ifsc || null,
        reference_number: isAwardedOrEligible ? (matchedOrder?.order_no || matchedOrder?.rtgs_urn || null) : null,
      }
    })

    return ok(statuses)
  } catch (e) {
    return serverError('Failed to load payment status', e instanceof Error ? e.message : String(e))
  }
}
