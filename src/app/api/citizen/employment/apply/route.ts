import { NextRequest, NextResponse } from 'next/server'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenEmploymentApplySchema } from '@/shared/schemas/employment-application.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Container } from '@/core/di/Container'
import { db } from '@/lib/db'
import { employmentConfig } from '@/core/config/employment.config'

/**
 * GET /api/citizen/employment/apply?pool_id=<uuid>
 * Auto-populate candidate profile details for Form-V and Form-VI application intake.
 *
 * Statutory Gating:
 * - Citizen session authentication via getCurrentCitizen()
 * - Pool existence and threshold status (>= 2.0000 acres, apply_button_unlocked)
 * - Candidate PAN hash verification (nominee_pan_hash === citizen.pan_hash)
 * - Dual persona prefill: PAF family member vs registered citizen outsider nominee
 */
export async function GET(request: NextRequest) {
  try {
    const citizen = await getCurrentCitizen()
    if (!citizen) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Citizen session required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const pool_id = searchParams.get('pool_id')
    if (!pool_id) {
      return NextResponse.json(
        { success: false, error: 'pool_id query parameter is required' },
        { status: 400 }
      )
    }

    // 1. Fetch nominee pool
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
        land_owner: true,
        project: true,
      },
    })

    if (!pool) {
      return NextResponse.json(
        { success: false, error: 'Nominee pool not found' },
        { status: 404 }
      )
    }

    // 2. Validate statutory threshold
    const pooledAcreage = Number(pool.pooled_acreage || 0)
    const isThresholdMet =
      pool.status === employmentConfig.poolStatuses.THRESHOLD_MET ||
      pool.apply_button_unlocked === true ||
      pooledAcreage >= employmentConfig.minPoolAcreage

    if (!isThresholdMet) {
      return NextResponse.json(
        {
          success: false,
          error: `POOL_THRESHOLD_NOT_MET: Nominee pool requires >= ${employmentConfig.minPoolAcreage.toFixed(4)} acres (current: ${pooledAcreage.toFixed(4)} ac, status: ${pool.status})`,
        },
        { status: 400 }
      )
    }

    // 3. Identity verification gate: Candidate must be logged in with their own citizen account
    const citizenPanHash = citizen.pan_hash || (citizen.pan_number ? IdentityCryptoService.hashPAN(citizen.pan_number) : '')
    if (!citizenPanHash || citizenPanHash !== pool.nominee_pan_hash) {
      return NextResponse.json(
        {
          success: false,
          error: 'UNAUTHORIZED_NOMINEE_IDENTITY: Only the nominated candidate can apply for employment from their own citizen account',
        },
        { status: 403 }
      )
    }

    // 4. Candidate Bio-data resolution & Pre-fill
    // Check if nominee is a PAF family member
    const pafMember = await db.paf_family_member.findFirst({
      where: { pan_hash: pool.nominee_pan_hash },
      include: { paf_family: true, land_owner: true },
    })

    const isPaf = !!pafMember

    // Claims lookup
    const claimIds = [
      ...new Set(
        pool.nominee_pool_contribution
          .map((c: any) => c.form_i_claim_id ?? c.share_register?.claim_id)
          .filter(Boolean)
      ),
    ] as string[]

    const claimRows = claimIds.length
      ? await db.form_i_claim.findMany({
          where: { id: { in: claimIds } },
          select: {
            id: true,
            claimant_name: true,
            present_address: true,
            permanent_address: true,
            caste_category: true,
            form_i_claim_plot: {
              select: {
                id: true,
                plot_no: true,
                khatian_no: true,
                plot_schedule_id: true,
                plot_id: true,
                khatian_id: true,
              },
            },
          },
        })
      : []

    const claimMap = new Map(claimRows.map((c: any) => [c.id, c]))
    const primaryClaim: any = claimRows[0] || {}

    // Contributing plots resolution: collect schedule_id, plot_id, and plot_no identifiers
    const scheduleIds = new Set<bigint>()
    const plotNoKeys = new Set<string>()

    for (const contrib of pool.nominee_pool_contribution || []) {
      if (contrib.share_register?.schedule_id != null) {
        try { scheduleIds.add(BigInt(contrib.share_register.schedule_id)) } catch {}
      }
      if (contrib.plot_id) {
        const pIdStr = String(contrib.plot_id).trim()
        plotNoKeys.add(pIdStr)
        if (/^\d+$/.test(pIdStr)) {
          try { scheduleIds.add(BigInt(pIdStr)) } catch {}
        }
      }
    }

    for (const claim of claimRows) {
      for (const p of (claim as any).form_i_claim_plot || []) {
        if (p.plot_schedule_id != null && p.plot_schedule_id !== '') {
          try { scheduleIds.add(BigInt(p.plot_schedule_id)) } catch {}
        }
        if (p.plot_id != null) {
          try { scheduleIds.add(BigInt(p.plot_id)) } catch {}
        }
        if (p.plot_no) {
          plotNoKeys.add(String(p.plot_no).trim())
        }
      }
    }

    const plotSchedules = (scheduleIds.size > 0 || plotNoKeys.size > 0)
      ? await db.plot_schedule.findMany({
          where: {
            OR: [
              ...(scheduleIds.size > 0 ? [{ schedule_id: { in: Array.from(scheduleIds) } }] : []),
              ...(plotNoKeys.size > 0 ? [{ plot_no: { in: Array.from(plotNoKeys) } }] : []),
              ...(plotNoKeys.size > 0 ? [{ plot_number: { in: Array.from(plotNoKeys) } }] : []),
            ],
          },
          select: {
            schedule_id: true,
            plot_no: true,
            plot_number: true,
            bata_no: true,
            mouza_lgd: true,
            jl_no: true,
            plot_id: true,
          },
        })
      : []

    const schedByScheduleId = new Map<string, any>()
    const schedByPlotNo = new Map<string, any>()
    const schedByPlotId = new Map<string, any>()
    const schedByPlotNumber = new Map<string, any>()

    for (const s of plotSchedules) {
      if (s.schedule_id != null) schedByScheduleId.set(String(s.schedule_id), s)
      if (s.plot_no) schedByPlotNo.set(String(s.plot_no).trim(), s)
      if (s.plot_id != null) schedByPlotId.set(String(s.plot_id), s)
      if (s.plot_number) schedByPlotNumber.set(String(s.plot_number).trim(), s)
    }

    const mouzaLgds = new Set<bigint>()
    for (const s of plotSchedules) {
      if (s.mouza_lgd != null) {
        try { mouzaLgds.add(BigInt(s.mouza_lgd)) } catch {}
      }
    }

    for (const claim of claimRows) {
      for (const p of (claim as any).form_i_claim_plot || []) {
        if (p.khatian_id && typeof p.khatian_id === 'string') {
          const match = p.khatian_id.match(/^(\d{8})/)
          if (match) {
            try { mouzaLgds.add(BigInt(match[1])) } catch {}
          }
        }
      }
    }

    const mouzas = mouzaLgds.size > 0
      ? await db.mouza.findMany({
          where: { mouza_lgd: { in: Array.from(mouzaLgds) } },
          select: { mouza_lgd: true, mouza_en: true, jl_no: true },
        })
      : []
    const mouzaMap = new Map(mouzas.map((m: any) => [String(m.mouza_lgd), m]))

    const contributingPlots = (pool.nominee_pool_contribution || []).map((contrib: any) => {
      const claim: any = claimMap.get(contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? '')
      const matchedPlot = (claim?.form_i_claim_plot || []).find(
        (p: any) =>
          p.id === contrib.form_i_claim_plot_id ||
          (contrib.plot_id && (p.plot_no === contrib.plot_id || String(p.plot_id) === String(contrib.plot_id)))
      ) || claim?.form_i_claim_plot?.[0]

      const sched =
        (contrib.share_register?.schedule_id && schedByScheduleId.get(String(contrib.share_register.schedule_id))) ||
        (matchedPlot?.plot_schedule_id && schedByScheduleId.get(String(matchedPlot.plot_schedule_id))) ||
        (contrib.plot_id && schedByScheduleId.get(String(contrib.plot_id))) ||
        (contrib.plot_id && schedByPlotId.get(String(contrib.plot_id))) ||
        (matchedPlot?.plot_id && schedByPlotId.get(String(matchedPlot.plot_id))) ||
        (matchedPlot?.plot_no && schedByPlotNo.get(String(matchedPlot.plot_no).trim())) ||
        (contrib.plot_id && schedByPlotNo.get(String(contrib.plot_id).trim())) ||
        (matchedPlot?.plot_no && schedByPlotNumber.get(String(matchedPlot.plot_no).trim())) ||
        (contrib.plot_id && schedByPlotNumber.get(String(contrib.plot_id).trim()))

      let mouzaInfo = sched?.mouza_lgd ? mouzaMap.get(String(sched.mouza_lgd)) : null
      if (!mouzaInfo && matchedPlot?.khatian_id) {
        const match = String(matchedPlot.khatian_id).match(/^(\d{8})/)
        if (match) mouzaInfo = mouzaMap.get(match[1])
      }

      let plotNo = 'NA'
      if (sched?.plot_number) {
        plotNo = sched.bata_no ? `${sched.plot_number}/${sched.bata_no}` : sched.plot_number
      } else if (matchedPlot?.plot_no) {
        plotNo = matchedPlot.plot_no
      } else if (contrib.plot_id) {
        plotNo = contrib.plot_id
      }

      const khatianNo = contrib.share_register?.khatian_no || matchedPlot?.khatian_no || 'NA'
      const mouza = mouzaInfo?.mouza_en || contrib.share_register?.mouza || contrib.share_register?.village_name || null
      const jlNo = (sched?.jl_no ? String(sched.jl_no) : '') || (mouzaInfo?.jl_no ? String(mouzaInfo.jl_no) : '') || (contrib.share_register?.jl_no ? String(contrib.share_register.jl_no) : '')
      const landownerName = contrib.share_register?.landowner_name || claim?.claimant_name || pool.land_owner?.full_name || 'Landowner'

      return {
        contribution_id: contrib.id,
        plot_no: plotNo,
        khatian_no: khatianNo,
        mouza: mouza,
        jl_no: jlNo || 'NA',
        share_acres: Number(contrib.share_acres || 0),
        status: contrib.status || 'ACTIVE',
        landowner_name: landownerName,
      }
    })

    // Check existing application data if any
    const existingApp = pool.application
    const existingFormV = (existingApp?.form_v_data as Record<string, any>) || {}
    const existingFormVI = (existingApp?.form_vi_data as Record<string, any>) || {}

    // Bio-data resolution
    const nomineeName = (
      existingFormV.nominee_name ||
      pafMember?.member_name ||
      citizen.full_name ||
      citizen.name ||
      pool.nominee_name ||
      pool.land_owner?.full_name ||
      ''
    ).trim()

    const nomineeFatherName = (
      existingFormV.nominee_father_name ||
      citizen.father_husband_name ||
      pool.land_owner?.full_name ||
      ''
    ).trim()

    let rawDob = existingFormV.nominee_dob || ''
    if (!rawDob && citizen.date_of_birth) {
      rawDob = new Date(citizen.date_of_birth).toISOString().split('T')[0]
    }

    const rawGender = existingFormV.nominee_gender || citizen.gender || pafMember?.gender || 'M'
    const nomineeGender: 'M' | 'F' | 'T' =
      String(rawGender).toUpperCase().startsWith('F')
        ? 'F'
        : String(rawGender).toUpperCase().startsWith('T')
          ? 'T'
          : 'M'

    const nomineeCategory = (
      existingFormV.nominee_category ||
      pool.land_owner?.caste_category ||
      pafMember?.paf_family?.sc_st_obc ||
      primaryClaim.caste_category ||
      'General'
    ).trim()

    const nomineePhone = (
      existingFormV.nominee_phone ||
      citizen.mobile ||
      ''
    ).replace(/\D/g, '')

    const nomineeAddress = (
      existingFormV.nominee_address ||
      pool.land_owner?.permanent_address ||
      pool.land_owner?.present_address ||
      primaryClaim.permanent_address ||
      primaryClaim.present_address ||
      ''
    ).trim()

    const prefillData = {
      pool_id: pool.pool_id,
      proj_cd: pool.proj_cd,
      project_name: (pool.project as any)?.projNm || pool.proj_cd,
      pooled_acreage: Number(pool.pooled_acreage).toFixed(4),
      contributing_plots: contributingPlots,
      signed_form_a_doc_id: (pool as any).signed_form_a_doc_id || null,
      form_v: {
        nominee_name: nomineeName,
        nominee_father_name: nomineeFatherName,
        nominee_gender: nomineeGender,
        nominee_dob: rawDob,
        nominee_category: nomineeCategory,
        nominee_education: existingFormV.nominee_education || '',
        technical_skills: existingFormV.technical_skills || '',
        work_experience: existingFormV.work_experience || '',
        identification_mark_1: existingFormV.identification_mark_1 || '',
        identification_mark_2: existingFormV.identification_mark_2 || '',
        voter_epic: existingFormV.voter_epic || '',
        nominee_pan: citizen.pan_number || (existingFormV.nominee_pan || ''),
        nominee_address: nomineeAddress,
        nominee_phone: nomineePhone,
        marital_status: existingFormV.marital_status || 'Single',
        relative_ecl_employee: existingFormV.relative_ecl_employee || null,
        medical_fitness: existingFormV.medical_fitness ?? true,
      },
      form_vi: {
        relationship_with_landloser:
          existingFormVI.relationship_with_landloser ||
          (isPaf ? 'Family Member' : pool.relationship_with_landloser || 'Nominee'),
        never_employed_declaration: existingFormVI.never_employed_declaration ?? false,
        xor_acknowledgment: existingFormVI.xor_acknowledgment ?? false,
        witness_1: existingFormVI.witness_1 || null,
        witness_2: existingFormVI.witness_2 || null,
      },
      is_paf: isPaf,
      application_code: existingApp?.application_code || null,
      state: existingApp?.state || null,
    }

    return NextResponse.json({
      success: true,
      prefill_data: prefillData,
      contributing_plots: contributingPlots,
      is_paf: isPaf,
    })
  } catch (error: any) {
    console.error('Error in GET /api/citizen/employment/apply:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/citizen/employment/apply
 * Official Citizen Application Intake for Form-V and Form-VI.
 *
 * Statutory Validations:
 * - Citizen session authentication via getCurrentCitizen()
 * - Body validation via CitizenEmploymentApplySchema.safeParse()
 * - Candidate identity verification (citizen PAN === Form-V nominee_pan)
 * - Delegation to ApplyEmploymentUseCase for threshold, BR-1 lifetime limit, and persistence
 */
export async function POST(request: NextRequest) {
  try {
    const citizen = await getCurrentCitizen()
    if (!citizen) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Citizen authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json().catch(() => null)
    if (!body) {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body' },
        { status: 400 }
      )
    }

    // Validate payload against strict ApplyEmploymentSchema
    const { ApplyEmploymentSchema } = await import('@/shared/schemas/employment-application.schema')
    const parseResult = ApplyEmploymentSchema.safeParse(body)
    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          issues: parseResult.error.issues,
        },
        { status: 400 }
      )
    }

    const data = parseResult.data

    // Candidate PAN verification: Form-V nominee PAN must match logged-in citizen
    const citizenPanHash = citizen.pan_hash || (citizen.pan_number ? IdentityCryptoService.hashPAN(citizen.pan_number) : '')
    const formVPanHash = IdentityCryptoService.hashPAN(data.form_v.nominee_pan)

    if (citizenPanHash && formVPanHash !== citizenPanHash) {
      return NextResponse.json(
        {
          success: false,
          error: 'UNAUTHORIZED_NOMINEE_IDENTITY: Nominee PAN in Form-V does not match authenticated citizen account identity',
        },
        { status: 403 }
      )
    }

    // Delegate strictly through Container.applyEmploymentUseCase (enforces THRESHOLD_MET + apply_button_unlocked + 100% Form-A)
    const result = await Container.applyEmploymentUseCase.execute({
      pool_id: data.pool_id,
      actor_id: citizen.id || citizen.pan_number || 'CITIZEN_CANDIDATE',
      citizen_pan: citizen.pan_number || undefined,
      is_citizen_submission: true,
      form_v_data: data.form_v,
      form_vi_data: data.form_vi,
    })

    if (result.isFailure) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 422 }
      )
    }

    return NextResponse.json({
      success: true,
      application: result.value,
    })
  } catch (error: any) {
    console.error('Error in POST /api/citizen/employment/apply:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
