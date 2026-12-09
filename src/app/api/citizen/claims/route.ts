// GET /api/citizen/claims — Citizen claims listing with strict PII minimization (DEC-3, PII Protection)
import { ok, unauthorized, serverError } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET() {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)

    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen) {
      return unauthorized('Authentication required to view citizen claims')
    }

    const citizenPanHash = (((activeCitizen as any).pan_hash || (activeCitizen as any).aadhaar_hash || '') as string).toLowerCase().trim()
    let citizenPlainPan = (((activeCitizen as any).pan_number || '') as string).trim().toUpperCase()
    const citizenId = (activeCitizen.id || '').toLowerCase().trim()
    let citizenOwnerId = ((activeCitizen as any).owner_id || '').toLowerCase().trim()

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

    const allowedHashes = new Set<string>()
    if (citizenPanHash) allowedHashes.add(citizenPanHash)
    if (citizenPlainPan) {
      allowedHashes.add(citizenPlainPan.toLowerCase())
      const canonicalHash = IdentityCryptoService.hashPAN(citizenPlainPan)
      if (canonicalHash) allowedHashes.add(canonicalHash.toLowerCase())
    }

    const orConditions: any[] = []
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

    if (orConditions.length === 0) {
      return ok([])
    }

    const dbClaims = await db.form_i_claim.findMany({
      where: {
        OR: orConditions,
      },
      include: {
        form_i_claim_plot: true,
      },
      orderBy: { entry_ts: 'desc' },
    })

    const maskedClaims = dbClaims.map((c) => {
      const rawBankAcct = c.bank_account_number || ''
      const panLast4 = (activeCitizen as any).pan_last4 || (citizenPlainPan ? citizenPlainPan.slice(-4) : '')
      const acctLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''

      return {
        id: c.id,
        claim_code: c.claim_code,
        proposal_id: c.proposal_id,
        state: c.state,
        claimant_name: c.claimant_name || (activeCitizen as any).full_name || (activeCitizen as any).name || 'Citizen',
        father_husband_name: (c as any).father_husband_name || (activeCitizen as any).father_husband_name || '',
        pan_number_masked: panLast4 ? `•••• ${panLast4}` : '',
        account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        bank_account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        bank_name: c.bank_name || null,
        bank_branch: c.bank_branch || null,
        bank_ifsc: c.bank_ifsc || null,
        submitted_at: c.submitted_at,
        transparency_window_ends_at: c.transparency_window_ends_at,
        signed_form_i_doc_id: c.signed_form_i_doc_id || null,
        form_v_eligible: c.form_v_eligible,
        ecl_approval_status: c.ecl_approval_status,
        plots: (c.form_i_claim_plot || []).map((p) => ({
          id: p.id,
          plot_no: p.plot_no,
          khatian_no: p.khatian_no,
          own_share_acres: p.own_share_acres ? Number(p.own_share_acres) : 0,
          total_ror_area: p.total_ror_area ? Number(p.total_ror_area) : 0,
          opted_monetary: p.opted_monetary_in_lieu,
        })),
      }
    })

    return ok(maskedClaims)
  } catch (e) {
    return serverError('Failed to load citizen claims', e instanceof Error ? e.message : String(e))
  }
}
