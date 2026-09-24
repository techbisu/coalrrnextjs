// GET /api/employment — list employment applications + temporal Form-IX/X status
import { db } from '@/lib/db'
import { ok, serverError, dec } from '../_lib'
import { NomineePoolThresholdCalculator, EMPLOYMENT_GATE_ACRES } from '@/lib/engines'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'

const thresholdCalc = new NomineePoolThresholdCalculator()

export async function GET(_req: NextRequest) {
  const auth = await authorizeApi('employment.view')
  if (auth.error) return auth.error

  try {
    // Query M40-aligned application table under @@schema("employment")
    const apps = await db.application.findMany({
      include: {
        nominee_pool: {
          include: {
            nominee_pool_contribution: {
              include: {
                form_i_claim: {
                  include: {
                    citizen: { select: { full_name: true } },
                    form_i_claim_plot: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })

    const projectIds = [...new Set(apps.map((a) => a.project_id))]
    const projectClient = (db as any).Project ?? db.project
    const projects = await projectClient.findMany({ where: { projCd: { in: projectIds } } })
    const projectMap = new Map<string, any>(projects.map((p: any) => [p.projCd, p]))

    // Cache project temporal status
    const formIXMap = new Map<string, any>()
    const formXMap = new Map<string, any>()

    for (const pId of projectIds) {
      formIXMap.set(pId, await employmentLedgerTemporalService.getFormIXStatus(pId))
      formXMap.set(pId, await employmentLedgerTemporalService.getFormXStatus(pId))
    }

    const result = apps.map((a) => {
      const contributions = a.nominee_pool?.nominee_pool_contribution ?? []
      const shares = contributions.map((c) => c.share_acres.toString())
      const liveThreshold = thresholdCalc.calculate(shares)

      const pFormIX = formIXMap.get(a.project_id)
      const pFormX = formXMap.get(a.project_id)

      return {
        id: a.application_id,
        application_id: a.application_id,
        application_code: a.application_code,
        project_id: a.project_id,
        projectName: projectMap.get(a.project_id)?.projNm || a.project_id,
        nominee_name: a.nominee_name || a.nominee_pool?.nominee_name || 'Nominee',
        nominee_gender: a.nominee_gender,
        nominee_category: a.nominee_category,
        state: a.state,
        job_serial_no: a.job_serial_no,
        job_serial_code: a.job_serial_code,

        // Temporal Form-IX & Form-X data from entitlement_ledger
        form_ix: pFormIX,
        form_x: pFormX,
        form_ix_balance_acres: pFormIX ? pFormIX.consumed_acres.toFixed(4) : '0.0000',
        form_x_balance_jobs: pFormX ? pFormX.remaining_jobs : 0,

        // Live threshold status (recomputed for UI)
        livePooledAcreage: liveThreshold.pooled_acreage.format(),
        threshold: EMPLOYMENT_GATE_ACRES.toString(),
        hasCrossedThreshold: liveThreshold.hasCrossedThreshold,
        remainingToThreshold: liveThreshold.remainingToThreshold.format(),
        apply_button_unlocked: a.nominee_pool.apply_button_unlocked,
        exception_flags: a.exception_flags,
        contributionCount: a.nominee_pool.nominee_pool_contribution.length,
        contributions: a.nominee_pool.nominee_pool_contribution.map((c) => {
          return {
            share_acres: dec(c.share_acres),
            claimant_name: (c.form_i_claim as any)?.citizen?.full_name || (c.form_i_claim as any)?.claimant_name || '',
            plot_number: c.form_i_claim?.form_i_claim_plot[0]?.plot_no || c.form_i_claim?.form_i_claim_plot[0]?.plot_schedule_id || 'N/A',
          }
        }),
      }
    })

    return ok(result)
  } catch (e) {
    return serverError('Failed to load employment applications', e instanceof Error ? e.message : String(e))
  }
}
