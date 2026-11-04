// GET /api/citizen/capabilities — what the logged-in citizen can do in the portal.
// Preferred path: citizen.get_capabilities(PAN hash) — the M33 SQL function.
// Falls back to direct queries when the function is not installed on the DB yet.
import { ok, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { claimRepository, shareRegisterRepository } from '@/infrastructure/di/Container'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET() {
  try {
    const citizen = await getCurrentCitizen()
    if (!citizen) return ok({ citizen: null, capabilities: null })

    const pan_hash = citizen.pan_hash

    // Try the SQL function first (single round-trip, one source of truth).
    try {
      const rows = await db.$queryRaw<{ get_capabilities: any }[]>`
        SELECT citizen.get_capabilities(${pan_hash}::char(64)) AS get_capabilities
      `
      if (rows?.[0]?.get_capabilities) {
        const caps = rows[0].get_capabilities
        if (caps?.claims && Array.isArray(caps.claims)) {
          caps.claims = caps.claims.map((cl: any) => {
            const epic = cl.epic_no || (cl.epic_no_enc ? IdentityCryptoService.decrypt(cl.epic_no_enc) : null) || null
            return {
              ...cl,
              epic_no: epic,
              epic_no_masked: cl.epic_no_masked || (epic ? IdentityCryptoService.mask(epic, 'EPIC') : null),
              date_of_birth: cl.date_of_birth || citizen.date_of_birth || null,
            }
          })
        }
        return ok({ citizen, capabilities: caps })
      }
    } catch {
      // Function missing (migration not run) — fall through to TS fallback.
    }

    // TS fallback: same shape as the SQL function, keyed by the caller's own citizen_id.
    const [claims, shareEntries] = await Promise.all([
      claimRepository.findByCitizen({
        pan_hash: citizen.pan_hash,
        citizen_id: citizen.id,
      }),
      citizen.owner_id
        ? shareRegisterRepository.findByOwnerId(citizen.owner_id)
        : Promise.resolve([]),
    ])

    const claimIds = claims.map((c) => c.id).filter(Boolean)
    const photoMap = new Map<string, string>()
    if (claimIds.length > 0) {
      try {
        const photoFiles = await db.file_attachment.findMany({
          where: {
            entity_id: { in: claimIds },
            module: 'LAND_LOSER_PHOTO',
          },
          select: { entity_id: true, file_id: true },
        })
        photoFiles.forEach((pf) => {
          if (pf.entity_id && pf.file_id) photoMap.set(pf.entity_id, pf.file_id)
        })
      } catch {}
    }

    const capabilities = {
      land_owner_id: citizen.owner_id,
      kyc_status: citizen.kyc_status,
      claims: claims.map((c) => {
        const submittedAt = c.submitted_at ? new Date(c.submitted_at) : (c.entry_ts ? new Date(c.entry_ts) : null)
        const twEndsDate = c.transparency_window_ends_at
          ? new Date(c.transparency_window_ends_at)
          : (submittedAt ? new Date(submittedAt.getTime() + 21 * 86400000) : null)
        const twEnds = twEndsDate ? twEndsDate.getTime() : null
        const daysRemaining = twEnds ? Math.ceil((twEnds - Date.now()) / 86400000) : null

        const plainEpic =
          (c as any).epic_no ||
          ((c as any).epic_no_enc ? IdentityCryptoService.decrypt((c as any).epic_no_enc) : null) ||
          null
        const maskedEpic =
          (c as any).epic_no_masked ||
          ((c as any).epic_no_enc
            ? IdentityCryptoService.mask(IdentityCryptoService.decrypt((c as any).epic_no_enc), 'EPIC')
            : (plainEpic ? IdentityCryptoService.mask(plainEpic, 'EPIC') : null))

        return {
          id: c.id,
          claim_code: c.claim_code,
          claimant_name: citizen.full_name || 'Citizen',
          father_husband_name: c.father_husband_name || citizen.father_husband_name || '',
          pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
          pan_number: citizen.pan_number || null,
          photo_doc_id: c.photo_doc_id || photoMap.get(c.id) || null,
          gender: c.gender || citizen.gender || null,
          status: c.state,
          state: c.state,
          submitted_at: c.submitted_at,
          transparency_window_ends_at: twEndsDate ? twEndsDate.toISOString() : null,
          daysRemaining,
          signed_form_i_doc_id: (c as any).signed_form_i_doc_id || null,
          form_v_eligible: (c as any).form_v_eligible ?? null,
          ecl_approval_status: (c as any).ecl_approval_status ?? null,
          epic_no: plainEpic,
          epic_no_masked: maskedEpic,
          date_of_birth: (c as any).date_of_birth || citizen.date_of_birth || null,
          present_address: (c as any).present_address || null,
          permanent_address: (c as any).permanent_address || null,
          occupation: (c as any).occupation || null,
          nationality: (c as any).nationality || 'Indian',
          religion: (c as any).religion || null,
          caste_category: (c as any).caste_category || null,
          bank_name: c.bank_name || null,
          bank_branch: c.bank_branch || null,
          bank_account_number: c.bank_account_number || null,
          bank_ifsc: c.bank_ifsc || null,
        plots: c.form_i_claim_plot.map((p) => ({
          id: p.id,
          plot_no: p.plot_no,
          khatian_no: p.khatian_no,
          own_share_acres: p.own_share_acres,
          total_ror_area: p.total_ror_area,
          // Plot-level Field 15 column is opted_monetary_in_lieu (the claim-level
          // name opted_monetary_in_lieu_of_employment does not exist on plots).
          opted_monetary: p.opted_monetary_in_lieu,
          title_approval_status: p.title_approval_status,
        })),
      }
    }),
      share_register_entries: shareEntries.map((s) => ({
        share_reg_id: s.share_reg_id,
        schedule_id: s.schedule_id,
        plot_id: s.plot_id,
        share_status: s.share_status,
        acq_mode_id: s.acq_mode_id,
      })),
      paf_families: [],
      nominee_pools: [],
      already_employed: false,
    }

    return ok({ citizen, capabilities })
  } catch (e) {
    return serverError('Failed to load capabilities', e instanceof Error ? e.message : String(e))
  }
}
