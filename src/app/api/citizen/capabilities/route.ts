// GET /api/citizen/capabilities — what the logged-in citizen can do in the portal.
// Preferred path: citizen.get_capabilities(PAN hash) — the M33 SQL function.
// Falls back to direct queries when the function is not installed on the DB yet.
import { ok, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'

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
        return ok({ citizen, capabilities: rows[0].get_capabilities })
      }
    } catch {
      // Function missing (migration not run) — fall through to TS fallback.
    }

    // TS fallback: same shape as the SQL function, keyed by the caller's own citizen_id.
    const [claims, shareEntries] = await Promise.all([
      db.form_i_claim.findMany({
        where: {
          OR: [
            { citizen_id_hash: citizen.pan_hash },
            { citizen_id: citizen.id },
            { meta: { contains: citizen.pan_hash } },
          ],
        },
        include: { form_i_claim_plot: true },
        orderBy: { entry_ts: 'desc' },
      }),
      citizen.owner_id
        ? db.$queryRaw<{ share_reg_id: string; schedule_id: string; plot_id: string; share_status: string; acq_mode_id: string }[]>`
            SELECT share_reg_id, schedule_id::text AS schedule_id, plot_id::text AS plot_id,
                   share_status, acq_mode_id::text AS acq_mode_id
            FROM claims.share_register WHERE owner_id = ${citizen.owner_id}::uuid
          `
        : Promise.resolve([]),
    ])

    const capabilities = {
      land_owner_id: citizen.owner_id,
      kyc_status: citizen.kyc_status,
      claims: claims.map((c) => ({
        id: c.id,
        claim_code: c.claim_code,
        status: c.state,
        state: c.state,
        submitted_at: c.submitted_at,
        transparency_window_ends_at: c.transparency_window_ends_at,
        form_v_eligible: (c as any).form_v_eligible ?? null,
        ecl_approval_status: (c as any).ecl_approval_status ?? null,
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
      })),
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
