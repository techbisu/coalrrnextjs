// GET /api/employment — list employment applications + temporal Form-IX/X status
import { db } from '@/lib/db'
import { ok, serverError, dec } from '../_lib'
import { NomineePoolThresholdCalculator, EMPLOYMENT_GATE_ACRES } from '@/lib/engines'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { documentInstanceRepository } from '@/infrastructure/di/modules/document-engine.di'
import { workflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'

const thresholdCalc = new NomineePoolThresholdCalculator()

export async function GET(_req: NextRequest) {
  const auth = await authorizeApi('employment.view', { allowCitizen: false })
  if (!auth.success) return auth.response

  try {
    // Query M40-aligned application table under @@schema("employment")
    // NOTE (schema-honest): employment_nominee_pool_contribution has NO
    // @relation to form_i_claim (scalar form_i_claim_id only). Traverse via
    // the real FK share_reg_id -> share_register, then batch-fetch claims by
    // contribution.form_i_claim_id ?? share_register.claim_id.
    const apps = await db.application.findMany({
      include: {
        nominee_pool: {
          include: {
            nominee_pool_contribution: {
              include: {
                share_register: {
                  include: {
                    khatian_share: {
                      include: {
                        khatian: { select: { khatian_no: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })

    // Batched claim lookup for all contributions across all apps (1 query).
    const allContribs = apps.flatMap((a) => a.nominee_pool?.nominee_pool_contribution ?? [])
    const claimIds = [...new Set(allContribs.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
    const claimRows = claimIds.length
      ? await db.form_i_claim.findMany({ where: { id: { in: claimIds } }, select: { id: true, claimant_name: true, plot_id: true } })
      : []
    const claimMap = new Map(claimRows.map((c) => [c.id, c]))

    // Fetch plot schedules for mouza + poss_status info (optimized: single query for all schedules)
    const plotScheduleIds = [...new Set(allContribs.map((c) => c.share_register?.schedule_id).filter(Boolean))]
    const plotSchedules = plotScheduleIds.length
      ? await db.plot_schedule.findMany({
          where: { schedule_id: { in: plotScheduleIds } },
          include: {
            mouza: { select: { mouza_en: true, jl_no: true } },
          }
        })
      : []
    const plotScheduleMap = new Map(plotSchedules.map((ps) => [ps.schedule_id.toString(), ps]))

    const projectIds = [...new Set(apps.map((a) => a.proj_cd))]
    const projectClient = db.project
    const projects = await projectClient.findMany({ where: { projCd: { in: projectIds } } })
    const projectMap = new Map<string, any>(projects.map((p: any) => [p.projCd, p]))

    // Cache project temporal status
    const formIXMap = new Map<string, any>()
    const formXMap = new Map<string, any>()

    for (const pId of projectIds) {
      formIXMap.set(pId, await employmentLedgerTemporalService.getFormIXStatus(pId))
      formXMap.set(pId, await employmentLedgerTemporalService.getFormXStatus(pId))
    }

    // Batched freeze status + Form-XIV lookup (zero N+1)
    const appIds = apps.map((a) => a.application_id)
    const expiresAtTsByEntity = Object.fromEntries(
      apps.map((a) => [
        a.application_id,
        a.publication_expires_ts ? Number(a.publication_expires_ts) : null,
      ])
    )
    const [freezeStatusByApp, formXivInstances] = await Promise.all([
      workflowFreezeService.getFreezeStatusBatch(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        appIds,
        {
          windowDays: employmentConfig.publicationWindowDays,
          expiresAtTsByEntity,
        }
      ),
      appIds.length > 0
        ? documentInstanceRepository.findManyByTemplateCode(DOCUMENT_TEMPLATES.FORM_XIV)
        : Promise.resolve([]),
    ])

    const formXivByApp = new Map<string, { pdf_file_id: string | null; document_instance_id: string }>()
    for (const inst of formXivInstances) {
      if (!inst.application_id || formXivByApp.has(inst.application_id)) continue
      formXivByApp.set(inst.application_id, {
        pdf_file_id: inst.pdf_file_id ?? null,
        document_instance_id: inst.document_instance_id,
      })
    }

    const result = apps.map((a) => {
      const contributions = a.nominee_pool?.nominee_pool_contribution ?? []
      const shares = contributions.map((c) => c.share_acres.toString())
      const liveThreshold = thresholdCalc.calculate(shares)

      const pFormIX = formIXMap.get(a.proj_cd)
      const pFormX = formXMap.get(a.proj_cd)
      const freezeStatus = freezeStatusByApp[a.application_id] ?? {
        isFrozen: false,
        freezeId: null,
        freezeType: null,
        reason: null,
        createdAtTs: null,
        expiresAtTs: null,
        remainingSeconds: 0,
        totalWindowDays: employmentConfig.publicationWindowDays,
        windowElapsed: false,
      }
      const formXiv = formXivByApp.get(a.application_id)

      return {
        id: a.application_id,
        application_id: a.application_id,
        application_code: a.application_code,
        pool_id: a.pool_id ?? a.nominee_pool?.pool_id ?? null,
        proj_cd: a.proj_cd,
        project_id: a.proj_cd,
        projectName: projectMap.get(a.proj_cd)?.projNm || a.proj_cd,
        nominee_name: a.nominee_name || a.nominee_pool?.nominee_name || 'Nominee',
        nominee_gender: a.nominee_gender,
        nominee_category: a.nominee_category,
        nominee_dob: a.nominee_dob ? a.nominee_dob.toISOString() : null,
        nominee_phone: a.nominee_phone || (a.form_v_data as any)?.nominee_phone || null,
        nominee_address: a.nominee_address || (a.form_v_data as any)?.nominee_address || null,
        nominee_education: a.nominee_education || (a.form_v_data as any)?.nominee_education || null,
        form_v_data: a.form_v_data,
        form_vi_data: a.form_vi_data,
        nominee_pan_hash: a.nominee_pan_hash,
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
        apply_button_unlocked: a.nominee_pool?.apply_button_unlocked ?? false,
        exception_flags: a.screening_data ? JSON.stringify(a.screening_data) : null,
        contributionCount: contributions.length,
        contributions: contributions.map((c) => {
          const claim = claimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '') as any
          const scheduleId = c.share_register?.schedule_id ? String(c.share_register.schedule_id) : null
          const plotSchedule = scheduleId ? plotScheduleMap.get(scheduleId) : null
          
          // Build mouza display: "Mouza Name (J.L. No. 108)"
          let mouzaDisplay = '—'
          if (plotSchedule?.mouza?.mouza_en) {
            const mouzaName = plotSchedule.mouza.mouza_en
            const jlNo = plotSchedule.mouza?.jl_no
            mouzaDisplay = jlNo ? `${mouzaName} (J.L. No. ${jlNo})` : mouzaName
          } else if (plotSchedule?.mouza_lgd) {
            mouzaDisplay = `LGD: ${plotSchedule.mouza_lgd}`
          }
          
          const khatianNo = (c.share_register as any)?.khatian_share?.khatian?.khatian_no || null
          
          return {
            contribution_id: c.id,
            share_acres: dec(c.share_acres),
            claimant_name: claim?.claimant_name || 'Family Member',
            plot_number: plotSchedule?.plot_no || plotSchedule?.plot_number || '—',
            khatian_no: khatianNo || '—',
            mouza: mouzaDisplay,
            status: c.status || 'ACTIVE',
            poss_status: plotSchedule?.poss_status || 'NOT_INITIATED',
            poss_gate_passed: (plotSchedule?.poss_status || 'NOT_INITIATED') === 'TAKEN',
          }
        }),
        publication_expires_ts: a.publication_expires_ts ? String(a.publication_expires_ts) : null,
        publication_data: a.publication_data ?? null,
        freezeStatus,
        form_xiv_pdf_file_id: formXiv?.pdf_file_id ?? null,
        form_xiv_instance_id: formXiv?.document_instance_id ?? null,
        entry_ts: String(a.entry_ts),
        updt_ts: a.updt_ts ? String(a.updt_ts) : null,
      }
    })

    return ok(result)
  } catch (e) {
    return serverError('Failed to load employment applications', e instanceof Error ? e.message : String(e))
  }
}
