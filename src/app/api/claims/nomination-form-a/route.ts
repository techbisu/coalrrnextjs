// GET /api/claims/nomination-form-a — List claims eligible for Statutory Nomination Form-A (Possession complete + NO monetary cash opted)
// POST /api/claims/nomination-form-a — Submit / save Nomination Form-A nomination
// PATCH /api/claims/nomination-form-a — Attach physically signed Form-A document instance
import { NextRequest } from 'next/server'
import { ok, badRequest, forbidden, serverError, readJson } from '../../_lib'
import { db } from '@/lib/db'
import { getClaimsUseCase, attachSignedFormAUseCase } from '@/infrastructure/di/Container'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'
import { randomUUID } from 'crypto'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { employmentConfig } from '@/core/config/employment.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { getCurrentCitizen, type CitizenAuthUser } from '@/lib/citizen-auth'
import { nowEpoch } from '@/shared/utils/epoch'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    let staffUser = auth.success ? auth.user : null
    let citizen: CitizenAuthUser | null = null
    if (!staffUser) {
      citizen = await getCurrentCitizen().catch(() => null)
      if (!citizen) {
        if (!auth.success) return auth.response
        return badRequest('Unauthorized')
      }
    }
    const user = staffUser

    const claimsResult = await getClaimsUseCase.execute()
    if (!claimsResult.isSuccess) {
      return serverError('Failed to load claims', claimsResult.error)
    }

    let allClaims = claimsResult.value || []

    const allowedHashes = new Set<string>()
    let citizenOwnerId = ''
    let citizenId = ''
    let citizenPanLast4 = ''
    let citizenFullName = ''

    if (citizen) {
      citizenId = (citizen.id || '').toLowerCase().trim()
      citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim()
      citizenPanLast4 = (citizen.pan_last4 || '').toLowerCase().trim()
      citizenFullName = (citizen.full_name || citizen.name || '').trim()
      if (citizen.pan_hash) allowedHashes.add(citizen.pan_hash.toLowerCase().trim())
      if (citizen.pan_number) {
        const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase()
        if (canonical) allowedHashes.add(canonical)
        allowedHashes.add(citizen.pan_number.toLowerCase().trim())
        if (!citizenPanLast4) citizenPanLast4 = citizen.pan_number.slice(-4).toLowerCase()
      }

      // Fallback owner_id resolution from db.account or db.land_owner if citizen.owner_id was null
      if (!citizenOwnerId) {
        try {
          const acc = await db.account.findUnique({
            where: { id: citizen.id },
            select: { owner_id: true, pan_hash: true, pan_number_enc: true },
          })
          if (acc) {
            if (acc.owner_id) citizenOwnerId = acc.owner_id.toLowerCase().trim()
            if (acc.pan_hash) allowedHashes.add(acc.pan_hash.toLowerCase().trim())
            if (acc.pan_number_enc && !citizen.pan_number) {
              const plain = IdentityCryptoService.decrypt(acc.pan_number_enc)
              if (plain) {
                const canon = IdentityCryptoService.hashPAN(plain)?.toLowerCase()
                if (canon) allowedHashes.add(canon)
                allowedHashes.add(plain.toLowerCase().trim())
                if (!citizenPanLast4) citizenPanLast4 = plain.slice(-4).toLowerCase()
              }
            }
          }
        } catch {}
      }

      if (!citizenOwnerId && allowedHashes.size > 0) {
        try {
          const owner = await db.land_owner.findFirst({
            where: { pan_hash: { in: Array.from(allowedHashes) } },
            select: { owner_id: true, full_name: true, pan_last4: true },
          })
          if (owner) {
            if (owner.owner_id) citizenOwnerId = owner.owner_id.toLowerCase().trim()
            if (!citizenPanLast4 && owner.pan_last4) citizenPanLast4 = owner.pan_last4.toLowerCase()
            if (!citizenFullName && owner.full_name) citizenFullName = owner.full_name.trim()
          }
        } catch {}
      }
    } else if (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin'))) {
      const citizenUser = user as any
      citizenId = (user.id || '').toLowerCase().trim()
      let userPanHash = (citizenUser.pan_hash || citizenUser.aadhaar_hash || '').toLowerCase().trim()
      let userPlainPan = (citizenUser.pan_number || '').trim().toUpperCase()
      if (citizenUser.owner_id) citizenOwnerId = citizenUser.owner_id.toLowerCase().trim()
      if (citizenUser.pan_last4) citizenPanLast4 = citizenUser.pan_last4.toLowerCase().trim()
      if (citizenUser.name || citizenUser.full_name) citizenFullName = (citizenUser.name || citizenUser.full_name).trim()

      try {
        const acc = await db.account.findUnique({
          where: { id: user.id },
          select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
        })
        if (acc) {
          if (acc.owner_id) citizenOwnerId = acc.owner_id.toLowerCase().trim()
          if (acc.pan_hash) allowedHashes.add(acc.pan_hash.toLowerCase().trim())
          if (acc.pan_number_enc && !userPlainPan) {
            userPlainPan = IdentityCryptoService.decrypt(acc.pan_number_enc) || ''
          }
        }
      } catch {
        // fallback
      }

      if (userPlainPan) {
        const canonicalPanHash = IdentityCryptoService.hashPAN(userPlainPan)?.toLowerCase()
        if (canonicalPanHash) allowedHashes.add(canonicalPanHash)
        allowedHashes.add(userPlainPan.toLowerCase())
        if (!citizenPanLast4) citizenPanLast4 = userPlainPan.slice(-4).toLowerCase()
      }
      if (userPanHash) allowedHashes.add(userPanHash)

      if (!citizenOwnerId && allowedHashes.size > 0) {
        try {
          const owner = await db.land_owner.findFirst({
            where: { pan_hash: { in: Array.from(allowedHashes) } },
            select: { owner_id: true, full_name: true, pan_last4: true },
          })
          if (owner) {
            if (owner.owner_id) citizenOwnerId = owner.owner_id.toLowerCase().trim()
            if (!citizenPanLast4 && owner.pan_last4) citizenPanLast4 = owner.pan_last4.toLowerCase()
            if (!citizenFullName && owner.full_name) citizenFullName = owner.full_name.trim()
          }
        } catch {}
      }
    }

    // Filter claims if scoped to citizen
    if (citizen || (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin')))) {
      allClaims = allClaims.filter((c: any) => {
        const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
        const cEntryBy = (c.entry_by || '').toLowerCase().trim()
        const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
        const cOwnerId = (c.owner_id || '').toLowerCase().trim()

        if (cHash && allowedHashes.has(cHash)) return true
        if (c.meta && typeof c.meta === 'string') {
          for (const h of allowedHashes) {
            if (c.meta.toLowerCase().includes(h)) return true
          }
        }
        if (citizenId && (cCitizenId === citizenId || cEntryBy === citizenId)) return true
        if (citizenOwnerId && cOwnerId === citizenOwnerId) return true
        return false
      })
    }

    // Fetch all Form 3 (FORM_III) generated document instances
    const form3Instances = await db.document_instance.findMany({
      where: { template_code: 'FORM_III' },
      select: { application_id: true },
    })
    const form3ClaimIdsSet = new Set<string>()
    for (const inst of form3Instances) {
      if (inst.application_id) {
        inst.application_id.split(',').map((s) => s.trim()).filter(Boolean).forEach((id) => form3ClaimIdsSet.add(id))
      }
    }

    // Fetch existing nominee pool contributions from DB
    const contributions = await db.employment_nominee_pool_contribution.findMany({
      include: {
        nominee_pool: true,
      },
    })
    const contributionMap = new Map(
      contributions.map((c) => [c.form_i_claim_id, c])
    )

    // Filter rule:
    // 1. Approved from Form 1 (state === 'APPROVED' || ecl_approval_status === 'APPROVED')
    // 2. Form-III (Form 3) document generated in DB
    // 3. Monetary Cash in Lieu NOT opted for plot
    const eligibleClaims = allClaims
      .filter((c: any) => {
        const isApproved = c.state === WORKFLOW_STAGE.APPROVED || c.ecl_approval_status === WORKFLOW_STAGE.APPROVED || c.is_approved === true
        const hasForm3 = form3ClaimIdsSet.has(c.id) || form3ClaimIdsSet.has(c.claim_code)

        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

        return isApproved && hasForm3 && unoptedPlots.length > 0
      })
      .map((c: any) => {
        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

        const unoptedShareAcres = unoptedPlots.reduce((sum: number, p: any) => sum + (Number(p.own_share_acres || p.share_acres) || 0), 0)
        const plotNumbersStr = unoptedPlots.map((p: any) => p.display_plot_no || p.plot_no || p.plot_number).filter(Boolean).join(', ')

        const contrib = contributionMap.get(c.id)
        return {
          ...c,
          own_share_acres: unoptedShareAcres > 0 ? unoptedShareAcres : c.own_share_acres,
          plot_number: plotNumbersStr || c.plot_number,
          plots: unoptedPlots,
          form_i_claim_plot: unoptedPlots,
          nominee_info: contrib
            ? {
              id: contrib.id,
              pool_id: contrib.pool_id,
              nominee_name: contrib.nominee_pool.nominee_name,
              pooled_acreage: Number(contrib.nominee_pool.pooled_acreage ?? 0),
              apply_button_unlocked: contrib.nominee_pool.apply_button_unlocked,
              share_acres: Number(contrib.share_acres ?? 0),
              status: 'NOMINATED',
            }
            : null,
        }
      })

    // Batch-resolve plot_schedule -> master.mouza (plus khatian fallback) before building eligiblePlots
    const scheduleIds = new Set<bigint>()
    const plotIdKeys = new Set<bigint>()
    const plotNoKeys = new Set<string>()
    const khatianIds = new Set<string>()
    const mouzaLgds = new Set<bigint>()

    for (const c of eligibleClaims) {
      const rawPlots = Array.isArray(c.plots) && c.plots.length > 0
        ? c.plots
        : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
      const unoptedPlots = rawPlots.filter(
        (p: any) =>
          (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true &&
          String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true'
      )

      for (const p of unoptedPlots) {
        if (p.plot_schedule_id != null && p.plot_schedule_id !== '') {
          try { scheduleIds.add(BigInt(p.plot_schedule_id)) } catch {}
        }
        if (p.plot_id != null && p.plot_id !== '') {
          try {
            const bigPlotId = BigInt(p.plot_id)
            scheduleIds.add(bigPlotId)
            plotIdKeys.add(bigPlotId)
          } catch {}
        }
        if (p.plot_no) plotNoKeys.add(String(p.plot_no).trim())
        if (p.plot_number) plotNoKeys.add(String(p.plot_number).trim())
        if (p.khatian_id && typeof p.khatian_id === 'string') {
          khatianIds.add(p.khatian_id)
          const match = p.khatian_id.match(/^(\d{8})/)
          if (match) {
            try { mouzaLgds.add(BigInt(match[1])) } catch {}
          }
        }
        if (p.mouza_lgd != null && p.mouza_lgd !== '') {
          try { mouzaLgds.add(BigInt(p.mouza_lgd)) } catch {}
        }
      }
    }

    const plotSchedules = (typeof db.plot_schedule?.findMany === 'function' && (scheduleIds.size > 0 || plotIdKeys.size > 0 || plotNoKeys.size > 0))
      ? await db.plot_schedule.findMany({
          where: {
            OR: [
              ...(scheduleIds.size > 0 ? [{ schedule_id: { in: Array.from(scheduleIds) } }] : []),
              ...(plotIdKeys.size > 0 ? [{ plot_id: { in: Array.from(plotIdKeys) } }] : []),
              ...(plotNoKeys.size > 0 ? [{ plot_no: { in: Array.from(plotNoKeys) } }] : []),
              ...(plotNoKeys.size > 0 ? [{ plot_number: { in: Array.from(plotNoKeys) } }] : []),
            ],
          },
          select: {
            schedule_id: true,
            plot_id: true,
            plot_no: true,
            plot_number: true,
            mouza_lgd: true,
            jl_no: true,
          },
        })
      : []

    const schedByScheduleId = new Map<string, any>()
    const schedByPlotId = new Map<string, any>()
    const schedByPlotNo = new Map<string, any>()
    const schedByPlotNumber = new Map<string, any>()

    for (const s of plotSchedules) {
      if (s.schedule_id != null) schedByScheduleId.set(String(s.schedule_id), s)
      if (s.plot_id != null) schedByPlotId.set(String(s.plot_id), s)
      if (s.plot_no) schedByPlotNo.set(String(s.plot_no).trim(), s)
      if (s.plot_number) schedByPlotNumber.set(String(s.plot_number).trim(), s)
      if (s.mouza_lgd != null) {
        try { mouzaLgds.add(BigInt(s.mouza_lgd)) } catch {}
      }
    }

    const khatians = (typeof db.khatian?.findMany === 'function' && khatianIds.size > 0)
      ? await db.khatian.findMany({
          where: { khatian_id: { in: Array.from(khatianIds) } },
          select: { khatian_id: true, khatian_no: true, mouza_lgd: true },
        })
      : []
    const khatianMap = new Map<string, any>(khatians.map((k: any) => [String(k.khatian_id), k]))
    for (const k of khatians) {
      if (k.mouza_lgd != null) {
        try { mouzaLgds.add(BigInt(k.mouza_lgd)) } catch {}
      }
    }

    const mouzas = (typeof db.mouza?.findMany === 'function' && mouzaLgds.size > 0)
      ? await db.mouza.findMany({
          where: { mouza_lgd: { in: Array.from(mouzaLgds) } },
          select: { mouza_lgd: true, mouza_en: true, mouza_loc_vern: true },
        })
      : []
    const mouzaMap = new Map<string, any>(mouzas.map((m: any) => [String(m.mouza_lgd), m]))

    const cleanMouza = (val: unknown): string => {
      const s = typeof val === 'string' ? val.trim() : ''
      if (!s || s === '-' || s.toUpperCase() === 'N/A') return ''
      return s
    }

    // Flatten to individual plots
    const eligiblePlots: any[] = []
    for (const c of eligibleClaims) {
      const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
      const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

      for (const p of unoptedPlots) {
        const sched =
          (p.plot_schedule_id != null && schedByScheduleId.get(String(p.plot_schedule_id))) ||
          (p.plot_id != null && (schedByPlotId.get(String(p.plot_id)) || schedByScheduleId.get(String(p.plot_id)))) ||
          (p.plot_no && (schedByPlotNo.get(String(p.plot_no).trim()) || schedByPlotNumber.get(String(p.plot_no).trim()))) ||
          (p.plot_number && (schedByPlotNo.get(String(p.plot_number).trim()) || schedByPlotNumber.get(String(p.plot_number).trim())))

        const khatianInfo = p.khatian_id ? khatianMap.get(String(p.khatian_id)) : null
        let mouzaInfo = sched?.mouza_lgd != null ? mouzaMap.get(String(sched.mouza_lgd)) : null
        if (!mouzaInfo && khatianInfo?.mouza_lgd != null) {
          mouzaInfo = mouzaMap.get(String(khatianInfo.mouza_lgd))
        }
        if (!mouzaInfo && p.mouza_lgd != null) {
          mouzaInfo = mouzaMap.get(String(p.mouza_lgd))
        }
        if (!mouzaInfo && p.khatian_id) {
          const match = String(p.khatian_id).match(/^(\d{8})/)
          if (match) mouzaInfo = mouzaMap.get(match[1])
        }

        const resolvedMouza =
          cleanMouza(mouzaInfo?.mouza_en) ||
          cleanMouza(mouzaInfo?.mouza_loc_vern) ||
          cleanMouza(p.mouza) ||
          cleanMouza(c.mouza) ||
          'Unspecified'

        const rawKhatianNo = typeof p.khatian_no === 'string' && p.khatian_no.trim() && p.khatian_no.trim() !== '-' ? p.khatian_no.trim() : ''

        eligiblePlots.push({
          plot_id: p.id,
          claim_id: c.id,
          claim_code: c.claim_code,
          claimant_name: c.claimant_name,
          father_husband_name: c.father_husband_name,
          plot_number: p.display_plot_no || p.plot_no || p.plot_number || c.plot_number,
          mouza: resolvedMouza,
          khatian_no: rawKhatianNo || khatianInfo?.khatian_no || c.khatian_no || 'N/A',
          own_share_acres: Number(p.own_share_acres || p.share_acres || 0) || Number(c.own_share_acres || 0),
          can_handover_possession: c.can_handover_possession !== false,
          opted_monetary_in_lieu_of_employment: false,
          form3_generated: true,
          nominee_info: c.nominee_info,
        })
      }
    }

    // Fetch all submitted nomination pools for the Submitted Form-A list view
    const submittedPools = await db.employment_nominee_pool.findMany({
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
      },
      orderBy: { updt_ts: 'desc' },
    })

    const poolIds = submittedPools.map((p) => p.pool_id)
    const allContribIds = submittedPools
      .flatMap((p) => (p.nominee_pool_contribution ?? []).map((c) => c.id))
      .filter(Boolean)

    const signedAttachments = (poolIds.length > 0 || allContribIds.length > 0)
      ? await db.file_attachment.findMany({
          where: {
            OR: [
              ...(poolIds.length > 0
                ? [{
                    entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL', 'nominee_pool'] },
                    entity_id: { in: poolIds },
                  }]
                : []),
              ...(allContribIds.length > 0
                ? [{
                    entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION, 'nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
                    entity_id: { in: allContribIds },
                  }]
                : []),
            ],
          },
        })
      : []

    const signedDocMap = new Map<string, string>()
    const contribSignedDocMap = new Map<string, string>()
    for (const a of signedAttachments) {
      const et = String(a.entity_type || '').toLowerCase()
      if (et === CHECKABLE_ENTITY_TYPES.NOMINEE_POOL || et === 'nominee_pool') {
        signedDocMap.set(a.entity_id, a.file_id)
      } else if (et === CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION || et === 'nominee_pool_contribution') {
        contribSignedDocMap.set(a.entity_id, a.file_id)
      }
    }

    // Batched claim lookup (contribution.form_i_claim_id ?? share_register.claim_id).
    const ndAllContribs = submittedPools.flatMap((p) => p.nominee_pool_contribution ?? [])
    const ndClaimIds = [...new Set(ndAllContribs.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
    const ndClaimRows = ndClaimIds.length
      ? await db.form_i_claim.findMany({
        where: { id: { in: ndClaimIds } },
        select: { id: true, claim_code: true, citizen_id_hash: true, claimant_name: true, form_i_claim_plot: true, citizen_id: true, owner_id: true },
      })
      : []
    const ndClaimMap = new Map(ndClaimRows.map((c) => [c.id, c]))

    const owners = await db.land_owner.findMany()
    const ownerMap = new Map(owners.map((o: any) => [o.pan_hash, o]))

    const isCitizenScoped = Boolean(
      citizen || (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin')))
    )

    const submittedNominations = submittedPools
      .filter((pool) => {
        if (!isCitizenScoped) return true

        // 1. Is nominee candidate?
        const candidateHashMatch = Boolean(
          pool.nominee_pan_hash && allowedHashes.has(pool.nominee_pan_hash.toLowerCase().trim())
        )
        const candidateFallbackMatch = Boolean(
          pool.nominee_pan_last4 &&
          citizenPanLast4 &&
          pool.nominee_pan_last4.toLowerCase() === citizenPanLast4.toLowerCase() &&
          pool.nominee_name &&
          citizenFullName &&
          pool.nominee_name.toLowerCase().trim() === citizenFullName.toLowerCase().trim()
        )
        const isCandidate = candidateHashMatch || candidateFallbackMatch
        if (isCandidate) return true

        // 2. Is contributing landowner?
        if (pool.owner_id && citizenOwnerId && pool.owner_id.toLowerCase() === citizenOwnerId) {
          return true
        }
        if (pool.entry_by && citizenId && pool.entry_by.toLowerCase() === citizenId) {
          return true
        }

        const poolContribs = pool.nominee_pool_contribution ?? []
        for (const c of poolContribs) {
          if (citizenId && c.entry_by && c.entry_by.toLowerCase() === citizenId) {
            return true
          }
          if (c.share_register) {
            if (citizenOwnerId && c.share_register.owner_id && c.share_register.owner_id.toLowerCase() === citizenOwnerId) {
              return true
            }
            if (c.share_register.pan_hash && allowedHashes.has(c.share_register.pan_hash.toLowerCase().trim())) {
              return true
            }
          }
          const cl = ndClaimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '')
          if (cl) {
            const clHash = (cl.citizen_id_hash || '').toLowerCase().trim()
            if (clHash && allowedHashes.has(clHash)) return true
            if (citizenId && cl.citizen_id && cl.citizen_id.toLowerCase() === citizenId) return true
            if (citizenOwnerId && cl.owner_id && cl.owner_id.toLowerCase() === citizenOwnerId) return true
            if (citizenId && (cl as any).entry_by && (cl as any).entry_by.toLowerCase() === citizenId) return true
          }
        }

        return false
      })
      .map((pool) => {
        const contributions = (pool.nominee_pool_contribution ?? []).map((c: any) => ({
          ...c,
          form_i_claim: ndClaimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '') ?? null,
        }))
        const claims = contributions.map((c) => c.form_i_claim).filter(Boolean)
        const allPlots = claims.flatMap((c: any) => c?.form_i_claim_plot || [])

        const claimantNames = Array.from(new Set(claims.map((c: any) => {
          const o: any = ownerMap.get(c.citizen_id_hash)
          return o?.full_name || c.claimant_name
        }).filter(Boolean))).join(', ') || 'N/A'
        const claimCodes = Array.from(new Set(claims.map((c) => c?.claim_code).filter(Boolean))).join(', ') || 'N/A'
        const plotNumbers = Array.from(new Set(allPlots.map((p: any) => getDisplayPlotNo(p.plot_no)).filter(Boolean))).join(', ') || 'N/A'

        const candidateHashMatch = Boolean(
          pool.nominee_pan_hash && allowedHashes.has(pool.nominee_pan_hash.toLowerCase().trim())
        )
        const candidateFallbackMatch = Boolean(
          pool.nominee_pan_last4 &&
          citizenPanLast4 &&
          pool.nominee_pan_last4.toLowerCase() === citizenPanLast4.toLowerCase() &&
          pool.nominee_name &&
          citizenFullName &&
          pool.nominee_name.toLowerCase().trim() === citizenFullName.toLowerCase().trim()
        )
        const isCandidate = Boolean(isCitizenScoped && (candidateHashMatch || candidateFallbackMatch))

        const poolContribDetails = contributions.map((c: any) => {
          const cl = c.form_i_claim
          const o: any = cl ? ownerMap.get(cl.citizen_id_hash) : null
          const ownerName = o?.full_name || cl?.claimant_name || 'Landowner'
          const cSignedDocId = contribSignedDocMap.get(c.id) || null
          const clHash = (cl?.citizen_id_hash || '').toLowerCase().trim()
          const isMyContribution = Boolean(
            isCitizenScoped && (
              (clHash && allowedHashes.has(clHash)) ||
              (citizenId && cl?.citizen_id && cl.citizen_id.toLowerCase() === citizenId) ||
              (citizenId && c.entry_by && c.entry_by.toLowerCase() === citizenId) ||
              (citizenOwnerId && cl?.owner_id && cl.owner_id.toLowerCase() === citizenOwnerId) ||
              (citizenOwnerId && c.share_register?.owner_id && c.share_register.owner_id.toLowerCase() === citizenOwnerId) ||
              (c.share_register?.pan_hash && allowedHashes.has(c.share_register.pan_hash.toLowerCase().trim())) ||
              (contributions.length <= 1 && citizenOwnerId && pool.owner_id && pool.owner_id.toLowerCase() === citizenOwnerId)
            )
          )
          return {
            id: c.id,
            share_acres: Number(c.share_acres ?? 0),
            owner_name: ownerName,
            owner_id: cl?.owner_id || pool.owner_id || null,
            claim_code: cl?.claim_code || null,
            signed_form_a_doc_id: cSignedDocId,
            is_my_contribution: isMyContribution,
          }
        })

        const myContrib = poolContribDetails.find((c) => c.is_my_contribution)
        const poolSignedDocId = signedDocMap.get(pool.pool_id) || (pool as any).signed_form_a_doc_id || null
        const mySignedDocId = myContrib?.signed_form_a_doc_id || (poolContribDetails.length <= 1 ? poolSignedDocId : null)

        let finalClaimantName = claimantNames
        let finalClaimCode = claimCodes
        let finalPlotNumbers = plotNumbers
        let finalPlotsCount = allPlots.length
        let finalContributions = poolContribDetails
        let finalPoolSignedDocId = poolSignedDocId

        // DPDP & Statutory Privacy: Landowners only see their own claim, name, and deeds.
        // Nominee candidate or Staff see full breakdown of all contributing landowners.
        if (isCitizenScoped && !isCandidate) {
          const myContribs = poolContribDetails.filter((c) => c.is_my_contribution)
          const otherContribs = poolContribDetails.filter((c) => !c.is_my_contribution)

          const myNames = Array.from(new Set(myContribs.map((c) => c.owner_name).filter(Boolean)))
          const baseName = myNames.join(', ') || citizenFullName || 'Landowner'
          finalClaimantName = otherContribs.length > 0
            ? `${baseName} (+ ${otherContribs.length} co-sharer${otherContribs.length > 1 ? 's' : ''})`
            : baseName

          const myCodes = Array.from(new Set(myContribs.map((c) => c.claim_code).filter(Boolean)))
          const baseCode = myCodes.join(', ') || 'N/A'
          finalClaimCode = otherContribs.length > 0
            ? `${baseCode} (+ ${otherContribs.length} claim${otherContribs.length > 1 ? 's' : ''})`
            : baseCode

          const myPlots = contributions
            .filter((c: any) => poolContribDetails.find((d) => d.id === c.id)?.is_my_contribution)
            .flatMap((c: any) => c.form_i_claim?.form_i_claim_plot || [])
          if (myPlots.length > 0) {
            finalPlotNumbers = Array.from(new Set(myPlots.map((p: any) => getDisplayPlotNo(p.plot_no)).filter(Boolean))).join(', ') || 'N/A'
            finalPlotsCount = myPlots.length
          }

          finalContributions = poolContribDetails.map((c) => {
            if (c.is_my_contribution) {
              return c
            }
            return {
              ...c,
              owner_name: 'Co-Sharer Landowner',
              owner_id: null,
              claim_code: null,
              signed_form_a_doc_id: null,
            }
          })

          finalPoolSignedDocId = mySignedDocId
        }

        return {
          id: pool.pool_id,
          nominee_name: pool.nominee_name,
          relationship_with_landloser: pool.relationship_with_landloser || 'Son',
          signed_form_a_doc_id: finalPoolSignedDocId,
          my_contribution_id: myContrib?.id || null,
          my_signed_form_a_doc_id: mySignedDocId,
          contributions: finalContributions,
          pooled_acreage: Number(pool.pooled_acreage ?? 0),
          apply_button_unlocked: pool.apply_button_unlocked,
          claimant_name: finalClaimantName,
          claim_code: finalClaimCode,
          plot_numbers: finalPlotNumbers,
          entry_ts: pool.entry_ts,
          updt_ts: pool.updt_ts,
          has_application: normalizePoolApplications(pool.application).length > 0,
          plots_count: finalPlotsCount,
          role_in_pool: isCitizenScoped ? (isCandidate ? 'NOMINEE' : 'LANDOWNER') : 'STAFF',
        }
      })

    return ok({
      claims: eligibleClaims,
      plots: eligiblePlots,
      submitted_nominations: submittedNominations,
      total_eligible_count: eligiblePlots.length,
      nominated_count: eligiblePlots.filter((p: any) => p.nominee_info).length,
      pending_nomination_count: eligiblePlots.filter((p: any) => !p.nominee_info).length,
      is_citizen: isCitizenScoped,
    })
  } catch (e: any) {
    return serverError('Failed to load nomination claims', e.message || String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.contribute', 'pool.create', 'employment.apply', '*'])
    let staffUser = auth.success ? auth.user : null
    let citizen: CitizenAuthUser | null = null
    if (!staffUser) {
      citizen = await getCurrentCitizen().catch(() => null)
      if (!citizen) {
        if (!auth.success) return auth.response
        return badRequest('Unauthorized')
      }
    }

    const body = await readJson<any>(req)
    const parseResult = nomineeClaimSchema.safeParse(body)
    if (!parseResult.success) {
      const msg = parseResult.error.issues[0]?.message || 'Validation error'
      return badRequest(msg)
    }

    const {
      claim_id,
      nominee_name,
      relationship_with_landloser,
      nominee_aadhaar_epic,
      nominee_pan_no,
      date_of_birth,
      educational_qualification,
      nomination_share_percentage,
    } = parseResult.data

    // Fetch claim to verify existence and land share
    const claim = await db.form_i_claim.findUnique({
      where: { id: claim_id },
      include: { form_i_claim_plot: true },
    })

    if (!claim) {
      return badRequest('Form-I Claim not found')
    }

    // If citizen, verify ownership of claim
    if (citizen) {
      const allowedPanHashes = new Set<string>()
      if (citizen.pan_hash) allowedPanHashes.add(citizen.pan_hash.toLowerCase().trim())
      if (citizen.pan_number) {
        const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase()
        if (canonical) allowedPanHashes.add(canonical)
        allowedPanHashes.add(citizen.pan_number.toLowerCase().trim())
      }
      const cHash = (claim.citizen_id_hash || '').toLowerCase().trim()
      const cCitizenId = (claim.citizen_id || '').toLowerCase().trim()
      const cOwnerId = (claim.owner_id || '').toLowerCase().trim()
      const citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim()
      const citizenId = (citizen.id || '').toLowerCase().trim()

      const isOwner =
        (cHash && allowedPanHashes.has(cHash)) ||
        (citizenId && cCitizenId === citizenId) ||
        (citizenOwnerId && cOwnerId === citizenOwnerId)

      if (!isOwner) {
        return badRequest('You can only create nominations for your own verified land claims')
      }
    }

    // Re-validate write-side XOR condition (employment vs monetary compensation)
    const targetPlotId = (parseResult.data as any).plot_id || (body as any).plot_id
    const matchedTargetPlot = targetPlotId
      ? (claim.form_i_claim_plot || []).find(
          (p: any) => p.id === targetPlotId || p.plot_no === targetPlotId
        ) || null
      : null
    if (targetPlotId) {
      const targetPlot = db.form_i_claim_plot?.findFirst
        ? await db.form_i_claim_plot.findFirst({
            where: {
              OR: [
                { id: targetPlotId },
                { plot_no: targetPlotId, form_i_claim_id: claim.id },
              ],
            },
          })
        : null
      if (
        targetPlot &&
        (targetPlot.opted_monetary_in_lieu === true ||
          (targetPlot as any).opted_monetary_in_lieu_of_employment === true ||
          String(targetPlot.opted_monetary_in_lieu).toLowerCase() === 'true')
      ) {
        return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
      }
    } else {
      const rawPlots = claim.form_i_claim_plot || []
      const allOpted =
        rawPlots.length > 0 &&
        rawPlots.every(
          (p: any) =>
            p.opted_monetary_in_lieu === true ||
            p.opted_monetary_in_lieu_of_employment === true ||
            String(p.opted_monetary_in_lieu).toLowerCase() === 'true'
        )
      if (allOpted || (claim as any).opted_monetary_in_lieu === true || claim.opted_monetary_in_lieu_of_employment === true) {
        return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
      }
    }

    // Calculate total available plot share area for this claim/selected plots (excluding monetary-opted plots)
    const unoptedPlots = (claim.form_i_claim_plot || []).filter(
      (p: any) =>
        p.opted_monetary_in_lieu !== true &&
        p.opted_monetary_in_lieu_of_employment !== true &&
        String(p.opted_monetary_in_lieu).toLowerCase() !== 'true'
    )
    if (unoptedPlots.length === 0 && (claim.form_i_claim_plot || []).length > 0) {
      return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
    }

    const maxAvailablePlotShare = unoptedPlots.reduce(
      (sum, p) => sum + (Number(p.own_share_acres) || 0),
      0
    )

    if (maxAvailablePlotShare <= 0) {
      return badRequest('No eligible land share available on claim')
    }

    let nominatedShareInput = Number(body.nominated_share_acres || body.total_nominated_share_acres || 0)
    if (body.nominated_share_acres !== undefined && nominatedShareInput <= 0) {
      return badRequest('Nominated share acreage must be greater than 0')
    }

    if (nominatedShareInput <= 0 && body.nomination_share_percentage) {
      const pct = Number(body.nomination_share_percentage)
      if (pct > 0 && pct <= 100) {
        nominatedShareInput = (pct / 100) * maxAvailablePlotShare
      }
    }

    if (!nominatedShareInput || nominatedShareInput <= 0) {
      return badRequest('Nominated share acreage must be greater than 0')
    }

    // BACKEND VALIDATION: Nominee Share Area cannot be greater than Total Plot Share Area
    if (nominatedShareInput > maxAvailablePlotShare) {
      return badRequest('Nominated share exceeds available unpledged land share')
    }

    const totalShareAcres = nominatedShareInput

    const rawPan = (nominee_pan_no || '').trim().toUpperCase()
    const cleanNomineeId = nominee_aadhaar_epic.trim().toUpperCase()
    const isEpicPan = /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(cleanNomineeId)
    const effectivePan = rawPan || (isEpicPan ? cleanNomineeId : '')
    const nomineeHash = effectivePan ? IdentityCryptoService.hashPAN(effectivePan)! : IdentityCryptoService.hashPAN(cleanNomineeId)!
    const nomineePanLast4 = effectivePan ? effectivePan.slice(-4) : cleanNomineeId.slice(-4)

    const actorId = (staffUser?.id ? String(staffUser.id) : (citizen ? citizen.id : 'PORTAL')).slice(0, 64)

    // Strict fail-loud project resolution from body, claim, proposal, plot schedule, or plots
    let targetProjCd = (body as any).proj_cd || (body as any).project_id || (claim as any).proj_cd
    if (!targetProjCd && claim.proposal_id) {
      const prop = await db.acq_proposal.findUnique({
        where: { proposal_id: claim.proposal_id },
      })
      if (prop?.proj_cd) targetProjCd = prop.proj_cd
    }
    if (!targetProjCd && claim.plot_id) {
      const schedule = await db.plot_schedule.findFirst({
        where: { plot_no: claim.plot_id },
        include: { acq_proposal: true },
      })
      if (schedule?.acq_proposal?.proj_cd) {
        targetProjCd = schedule.acq_proposal.proj_cd
      }
    }
    if (!targetProjCd && claim.form_i_claim_plot?.length) {
      for (const cp of claim.form_i_claim_plot) {
        if (cp.plot_schedule_id) {
          const sched = await db.plot_schedule.findFirst({
            where: { schedule_id: BigInt(cp.plot_schedule_id) },
            include: { acq_proposal: true },
          })
          if (sched?.acq_proposal?.proj_cd) {
            targetProjCd = sched.acq_proposal.proj_cd
            break
          }
        }
        if (cp.plot_no) {
          const sched = await db.plot_schedule.findFirst({
            where: { plot_no: cp.plot_no },
            include: { acq_proposal: true },
          })
          if (sched?.acq_proposal?.proj_cd) {
            targetProjCd = sched.acq_proposal.proj_cd
            break
          }
        }
      }
    }

    if (!targetProjCd) {
      return badRequest(
        `PROJECT_RESOLUTION_FAILED: Cannot establish project for claim '${claim.id}'. ` +
        `Claim has no associated proposal, plot schedule, or valid project code.`
      )
    }

    const validProject = await db.project.findUnique({ where: { projCd: targetProjCd } })
    if (!validProject) {
      return badRequest(`PROJECT_RESOLUTION_FAILED: Project '${targetProjCd}' does not exist in master.project`)
    }

    // Verify share_register entry exists for statutory nomination (prefer target plot's share_reg_id for multi-khatian claims)
    const shareReg = matchedTargetPlot?.share_reg_id
      ? await db.share_register.findFirst({
          where: { share_reg_id: matchedTargetPlot.share_reg_id },
        })
      : await db.share_register.findFirst({
          where: {
            OR: [
              { claim_id: claim.id },
              { share_reg_id: claim.id },
            ],
          },
        })

    if (!shareReg) {
      return badRequest(
        `No verified share_register found for claim ${claim.id}. Employment nomination requires an adjudicated and verified land share from Module 3.`
      )
    }

    if (shareReg.share_status === 'EXHAUSTED_MONETARY' || shareReg.share_status === 'CANCELLED') {
      return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
    }

    const shareRegId = shareReg.share_reg_id

    // Pre-contribution XOR verification: ensure plot or share has not opted for monetary in lieu
    const monetaryCheckPlot = db.form_i_claim_plot?.findFirst
      ? await db.form_i_claim_plot.findFirst({
          where: {
            OR: [
              { share_reg_id: shareRegId, opted_monetary_in_lieu: true },
              { form_i_claim_id: claim.id, opted_monetary_in_lieu: true, ...(targetPlotId ? { id: targetPlotId } : {}) },
            ],
          },
        })
      : null
    if (monetaryCheckPlot && (targetPlotId || claim.form_i_claim_plot?.length === 1)) {
      return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
    }

    const runInTx = async <T>(callback: (tx: any) => Promise<T>): Promise<T> => {
      if (typeof (db as any).$transaction === 'function') {
        return (db as any).$transaction(callback)
      }
      return callback(db)
    }

    const { pool, contrib } = await runInTx(async (tx) => {
      let poolRecord = await tx.employment_nominee_pool.findFirst({
        where: { nominee_pan_hash: nomineeHash },
      })

      if (!poolRecord && effectivePan && cleanNomineeId !== effectivePan) {
        poolRecord = await tx.employment_nominee_pool.findFirst({
          where: { nominee_pan_hash: IdentityCryptoService.hashPAN(cleanNomineeId)! },
        })
      }

      if (poolRecord) {
        if (poolRecord.proj_cd && poolRecord.proj_cd !== targetProjCd) {
          throw new Error(
            `CROSS_PROJECT_POOLING_VIOLATION: Claim belongs to project '${targetProjCd}', but nominee pool is registered under project '${poolRecord.proj_cd}'. Cross-project nominee pooling is strictly prohibited under CIL R&R Policy.`
          )
        }
      }

      if (!poolRecord) {
        poolRecord = await tx.employment_nominee_pool.create({
          data: {
            pool_id: randomUUID(),
            nominee_pan_hash: nomineeHash,
            nominee_pan_last4: nomineePanLast4,
            proj_cd: targetProjCd,
            nominee_name,
            relationship_with_landloser: relationship_with_landloser || 'Son',
            owner_id: claim.owner_id || (citizen?.owner_id ?? null),
            pooled_acreage: 0 as any,
            apply_button_unlocked: false,
            entry_by: actorId,
          },
        })
      } else {
        poolRecord = await tx.employment_nominee_pool.update({
          where: { pool_id: poolRecord.pool_id },
          data: {
            nominee_pan_hash: nomineeHash,
            nominee_pan_last4: poolRecord.nominee_pan_last4 || nomineePanLast4,
            updt_by: actorId,
          },
        })
      }

      // Re-validate write-side XOR check directly on the pledged plot / share / claim before upsert
      const monetaryViolationInTx = tx.form_i_claim_plot?.findFirst
        ? await tx.form_i_claim_plot.findFirst({
            where: {
              OR: [
                { share_reg_id: shareRegId, opted_monetary_in_lieu: true },
                { form_i_claim_id: claim.id, opted_monetary_in_lieu: true, ...(targetPlotId ? { id: targetPlotId } : {}) },
              ],
            },
          })
        : null

      if (
        monetaryViolationInTx ||
        claim.opted_monetary_in_lieu_of_employment === true ||
        (claim as any).opted_monetary_in_lieu === true
      ) {
        throw new Error('MONETARY_XOR_VIOLATION')
      }

      if (typeof (tx as any).$executeRaw === 'function') {
        const lockKey = `npc:${shareRegId}`
        await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
      }

      // Create, update, or reactivate (from REVOKED) contribution link (find-then-mutate instead of upsert,
      // because Prisma upsert emits ON CONFLICT that conflicts with PostgreSQL partial unique index
      // uq_nominee_pool_contrib_share_active WHERE (status <> 'REVOKED') and compound constraint
      // uq_contribution_pool_share, causing SQLSTATE 42P10).
      const existingContrib = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: poolRecord.pool_id,
          share_reg_id: shareRegId,
        },
      })

      if (existingContrib?.status === employmentConfig.contributionStatuses.CONSUMED) {
        throw new Error('CONTRIBUTION_ALREADY_CONSUMED')
      }

      if (!existingContrib || existingContrib.status === employmentConfig.contributionStatuses.REVOKED) {
        const activeElsewhere = await tx.employment_nominee_pool_contribution.findFirst({
          where: {
            share_reg_id: shareRegId,
            status: { not: employmentConfig.contributionStatuses.REVOKED },
            pool_id: { not: poolRecord.pool_id },
          },
        })
        if (activeElsewhere) {
          throw new Error('SHARE_ALREADY_PLEDGED')
        }
      }

      const nowTs = nowEpoch()
      const contribution = existingContrib
        ? await tx.employment_nominee_pool_contribution.update({
            where: { id: existingContrib.id },
            data: {
              share_acres: totalShareAcres as any,
              form_i_claim_id: claim.id,
              status: employmentConfig.contributionStatuses.ACTIVE,
              revoked_reason: null,
              revoked_at: null,
              updt_by: actorId,
              updt_ts: nowTs,
            },
          })
        : await tx.employment_nominee_pool_contribution.create({
            data: {
              id: randomUUID(),
              pool_id: poolRecord.pool_id,
              share_reg_id: shareRegId,
              form_i_claim_id: claim.id,
              ...(matchedTargetPlot?.id ? { form_i_claim_plot_id: matchedTargetPlot.id } : {}),
              ...(claim.owner_id || citizen?.owner_id ? { owner_id: claim.owner_id || citizen?.owner_id } : {}),
              ...(matchedTargetPlot?.plot_no || claim.plot_id ? { plot_id: matchedTargetPlot?.plot_no || claim.plot_id } : {}),
              share_acres: totalShareAcres as any,
              status: employmentConfig.contributionStatuses.ACTIVE,
              nomination_source: employmentConfig.nominationSources.PORTAL,
              entry_by: actorId,
              entry_ts: nowTs,
              updt_ts: nowTs,
            },
          })

      // Authoritative SUM recomputation of pooled_acreage across all ACTIVE contributions
      const activeContributions = (await tx.employment_nominee_pool_contribution.findMany({
        where: {
          pool_id: poolRecord.pool_id,
          status: employmentConfig.contributionStatuses.ACTIVE,
        },
        select: { share_acres: true },
      })) || []

      const totalPooledAcreage = activeContributions.reduce(
        (sum: number, c: any) => sum + Number(c?.share_acres || 0),
        0
      )
      const isThresholdMet = totalPooledAcreage >= employmentConfig.minPoolAcreage

      const updatedPool = await tx.employment_nominee_pool.update({
        where: { pool_id: poolRecord.pool_id },
        data: {
          pooled_acreage: totalPooledAcreage.toFixed(4) as any,
          threshold_met: isThresholdMet,
          apply_button_unlocked: isThresholdMet,
          status: isThresholdMet ? employmentConfig.poolStatuses.THRESHOLD_MET : employmentConfig.poolStatuses.FORMING,
          updt_ts: nowTs,
        },
      })

      return { pool: updatedPool, contrib: contribution }
    })

    const sanitizeBigInt = (obj: any): any => {
      if (obj === null || obj === undefined) return obj
      if (typeof obj === 'bigint') return obj.toString()
      if (Array.isArray(obj)) return obj.map(sanitizeBigInt)
      if (typeof obj === 'object') {
        const out: any = {}
        for (const [k, v] of Object.entries(obj)) {
          out[k] = sanitizeBigInt(v)
        }
        return out
      }
      return obj
    }

    return ok({
      success: true,
      message: `Nomination Form-A recorded successfully for ${nominee_name}`,
      contribution: sanitizeBigInt(contrib),
      pool: sanitizeBigInt(pool),
    })
  } catch (e: any) {
    if (e.message === 'MONETARY_XOR_VIOLATION') {
      return badRequest('Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.')
    }
    if (e.message === 'SHARE_ALREADY_PLEDGED') {
      return badRequest('This land share is already pledged to another active or consumed nominee pool.')
    }
    if (e.message === 'CONTRIBUTION_ALREADY_CONSUMED') {
      return badRequest('This contribution has already been consumed for an employment appointment and cannot be modified.')
    }
    if (typeof e?.message === 'string' && e.message.includes('STATUTORY_VIOLATION')) {
      return badRequest(e.message)
    }
    if (e.message?.startsWith('CROSS_PROJECT_POOLING_VIOLATION')) {
      return badRequest(e.message)
    }
    return serverError('Failed to record nomination', e.message || String(e))
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.file.workspace.upload', 'pool.contribute', 'employment.apply', '*'])
    let staffUser = auth.success ? auth.user : null
    let citizen: CitizenAuthUser | null = null
    if (!staffUser) {
      citizen = await getCurrentCitizen().catch(() => null)
      if (!citizen) {
        if (!auth.success) return auth.response
        return badRequest('Unauthorized')
      }
    }

    const body = await readJson<{
      pool_id: string
      contribution_id?: string
      signed_form_a_doc_id?: string | null
      action?: 'attach' | 'remove'
    }>(req)
    const isRemove = body?.action === 'remove' || body?.signed_form_a_doc_id === null
    if (!body || !body.pool_id || (!isRemove && !body.signed_form_a_doc_id)) {
      return badRequest('pool_id and signed_form_a_doc_id are required')
    }

    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: body.pool_id },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      },
    })

    if (!pool) {
      return badRequest('Nominee pool not found')
    }

    const poolContributions = pool.nominee_pool_contribution ?? []
    let targetContributionId = (body.contribution_id || '').trim()

    if (targetContributionId) {
      const match = poolContributions.some((c) => c.id === targetContributionId)
      if (!match) {
        return badRequest(`Contribution '${targetContributionId}' does not belong to nomination pool '${body.pool_id}'`)
      }
    }

    if (citizen) {
      const allowedPanHashes = new Set<string>()
      if (citizen.pan_hash) allowedPanHashes.add(citizen.pan_hash.toLowerCase().trim())
      if (citizen.pan_number) {
        const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase()
        if (canonical) allowedPanHashes.add(canonical)
        allowedPanHashes.add(citizen.pan_number.toLowerCase().trim())
      }

      let citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim()
      if (!citizenOwnerId && allowedPanHashes.size > 0) {
        try {
          const owner = await db.land_owner.findFirst({
            where: { pan_hash: { in: Array.from(allowedPanHashes) } },
            select: { owner_id: true },
          })
          if (owner?.owner_id) {
            citizenOwnerId = owner.owner_id.toLowerCase().trim()
          }
        } catch {}
      }

      // Auto-detect citizen's contribution if contribution_id was not explicitly specified
      if (!targetContributionId) {
        for (const c of poolContributions) {
          const claimId = c.form_i_claim_id ?? c.share_register?.claim_id
          if (claimId) {
            const cl = await db.form_i_claim.findUnique({
              where: { id: claimId },
              select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
            })
            if (cl) {
              const clHash = (cl.citizen_id_hash || '').toLowerCase()
              const matches = (
                (clHash && allowedPanHashes.has(clHash)) ||
                (cl.citizen_id && cl.citizen_id.toLowerCase() === (citizen.id || '').toLowerCase()) ||
                (citizenOwnerId && cl.owner_id && cl.owner_id.toLowerCase() === citizenOwnerId)
              )
              if (matches) {
                targetContributionId = c.id
                break
              }
            }
          }
        }
        if (!targetContributionId && pool.owner_id && citizenOwnerId && pool.owner_id.toLowerCase() === citizenOwnerId) {
          if (poolContributions.length > 0) {
            targetContributionId = poolContributions[0].id
          }
        }
      }

      // 1. Is nominee candidate?
      const candidateHashMatch = Boolean(
        pool.nominee_pan_hash && allowedPanHashes.has(pool.nominee_pan_hash.toLowerCase().trim())
      )
      const candidateFallbackMatch = Boolean(
        pool.nominee_pan_last4 &&
        citizen.pan_last4 &&
        pool.nominee_pan_last4.toLowerCase() === citizen.pan_last4.toLowerCase() &&
        pool.nominee_name &&
        citizen.full_name &&
        pool.nominee_name.toLowerCase().trim() === citizen.full_name.toLowerCase().trim()
      )
      const isNominee = candidateHashMatch || candidateFallbackMatch

      // 2. Is landowner?
      let isLandowner = false
      if (citizenOwnerId && pool.owner_id && citizenOwnerId === pool.owner_id.toLowerCase()) {
        isLandowner = true
      }
      if (!isLandowner) {
        const contribClaimIds = poolContributions
          .map((c) => c.form_i_claim_id ?? c.share_register?.claim_id)
          .filter(Boolean) as string[]

        if (contribClaimIds.length > 0) {
          const matchedClaims = await db.form_i_claim.findMany({
            where: { id: { in: contribClaimIds } },
            select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
          })
          const citizenId = (citizen.id || '').toLowerCase()

          isLandowner = matchedClaims.some((c) => {
            const cHash = (c.citizen_id_hash || '').toLowerCase()
            return (
              (cHash && allowedPanHashes.has(cHash)) ||
              (c.citizen_id && c.citizen_id.toLowerCase() === citizenId) ||
              (citizenOwnerId && c.owner_id && c.owner_id.toLowerCase() === citizenOwnerId)
            )
          })
        }
      }

      if (!isNominee && !isLandowner) {
        return badRequest('Unauthorized: You can only upload signed Form-A documents for your own nomination pool')
      }

      // If targeting a specific contribution and citizen is not the candidate, ensure they own that contribution
      if (targetContributionId && !isNominee) {
        const targetContrib = poolContributions.find((c) => c.id === targetContributionId)
        if (targetContrib) {
          const claimId = targetContrib.form_i_claim_id ?? targetContrib.share_register?.claim_id
          if (claimId) {
            const cl = await db.form_i_claim.findUnique({
              where: { id: claimId },
              select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
            })
            if (cl) {
              const clHash = (cl.citizen_id_hash || '').toLowerCase()
              const matches = (
                (clHash && allowedPanHashes.has(clHash)) ||
                (cl.citizen_id && cl.citizen_id.toLowerCase() === (citizen.id || '').toLowerCase()) ||
                (citizenOwnerId && cl.owner_id && cl.owner_id.toLowerCase() === citizenOwnerId) ||
                (targetContrib.entry_by && (citizen.id || '') && targetContrib.entry_by.toLowerCase() === (citizen.id || '').toLowerCase()) ||
                (targetContrib.share_register?.owner_id && citizenOwnerId && targetContrib.share_register.owner_id.toLowerCase() === citizenOwnerId) ||
                (poolContributions.length <= 1 && citizenOwnerId && pool.owner_id && pool.owner_id.toLowerCase() === citizenOwnerId)
              )
              if (!matches) {
                return badRequest('Unauthorized: You can only upload signed Form-A documents for your own contributed share')
              }
            }
          }
        }
      }
    }

    const actorId = (staffUser?.id ? String(staffUser.id) : (citizen ? citizen.id : 'system')).slice(0, 64)

    const result = await attachSignedFormAUseCase.execute({
      pool_id: body.pool_id,
      contribution_id: targetContributionId || undefined,
      signed_form_a_doc_id: isRemove ? null : (body.signed_form_a_doc_id ?? null),
      actor_id: actorId,
      action: isRemove ? 'remove' : 'attach',
    })

    if (result.isFailure) {
      if (result.error.startsWith('FORM_A_LOCKED')) {
        return forbidden(result.error)
      }
      return badRequest(result.error)
    }

    return ok(result.value)
  } catch (e: any) {
    return serverError('Failed to update signed Form-A document', e.message || String(e))
  }
}
