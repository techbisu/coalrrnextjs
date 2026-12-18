import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { formatDOB, formatFixedNumber } from '@/lib/utils/formatters'
import { parseTimestamp } from '@/shared/utils/epoch'
import { employmentConfig } from '@/core/config/employment.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pickStr(fallback: string, ...candidates: unknown[]): string {
  for (const val of candidates) {
    if (val !== null && val !== undefined) {
      const s = String(val).trim()
      if (s.length > 0 && s !== 'null' && s !== 'undefined') {
        return s
      }
    }
  }
  return fallback
}

function toJsonObj(val: unknown): Record<string, any> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, any>
  }
  return {}
}

function maskAadhaarValue(formV: Record<string, any>): string {
  const last4 = pickStr('', formV.aadhaar_last4, formV.AadhaarLast4)
  if (last4) {
    return `XXXX-XXXX-${last4}`
  }

  const rawAadhaar = pickStr('', formV.aadhaar_no, formV.AadhaarNo)
  if (!rawAadhaar) return '—'

  const compact = rawAadhaar.replace(/\s+/g, '')
  if (/^\d{12}$/.test(compact)) {
    return `XXXX-XXXX-${compact.slice(-4)}`
  }
  return rawAadhaar
}

function formatPublicationDate(
  app: any,
  pubData: Record<string, any>,
  fallbackExpiresTs?: unknown
): string {
  const startMs = parseTimestamp(pubData.start_ts)
  if (startMs !== null && startMs > 0) {
    return formatDOB(startMs, 'Pending Publication')
  }

  if (pubData.published_at) {
    const publishedMs = parseTimestamp(pubData.published_at)
    if (publishedMs !== null && publishedMs > 0) {
      return formatDOB(publishedMs, 'Pending Publication')
    }
    return formatDOB(pubData.published_at, 'Pending Publication')
  }

  const expiresMs = parseTimestamp(app?.publication_expires_ts ?? fallbackExpiresTs)
  if (expiresMs !== null && expiresMs > 0) {
    const windowMs = employmentConfig.publicationWindowDays * 86400 * 1000
    return formatDOB(expiresMs - windowMs, 'Pending Publication')
  }

  return 'Pending Publication'
}

/**
 * FormXIVResolver — Statutory Form-XIV (21-Day Website Publication Synopsis)
 *
 * Implements ECL 7-Step SOP Processing / Form-XIV Website Publication Notice:
 * - Resolves all 20 DOCX placeholders in `src/lib/engines/docx/templates/Form-XIV-Template.docx`
 *   (plus `VoterNo` alias for `DocxGeneratorEngine` `{VoterCardNo}` -> `{VoterNo}` rewrite)
 * - Sources live records from `employment.application`, `employment.nominee_pool`,
 *   `employment.nominee_pool_contribution` -> `claims.share_register`, `acquisition.plot_schedule`,
 *   `acquisition.acq_proposal`, `master.land_owner`, `master.project`, `master.area`, and `master.acqu_mode`
 * - Signatory slots (HQ Vetting): Land Officer (L&RE HQ), GM (L&RE HQ)
 */
export class FormXIVResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const isUuid = UUID_REGEX.test(cleanId)
      const ctx = context || {}

      let app: any = ctx.application || null

      // 1. Load employment.application with project & nominee pool contributions
      if (!app && cleanId && typeof db.application?.findFirst === 'function') {
        app = await db.application.findFirst({
          where: {
            OR: [
              ...(isUuid ? [{ application_id: cleanId }] : []),
              { application_code: cleanId },
              ...(isUuid ? [{ pool_id: cleanId }] : []),
            ],
          },
          include: {
            project: {
              include: {
                project_mines: {
                  orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
                  include: {
                    mine: {
                      include: {
                        area: true,
                      },
                    },
                  },
                },
              },
            },
            nominee_pool: {
              include: {
                land_owner: true,
                nominee_pool_contribution: {
                  where: { status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] } },
                  orderBy: { entry_ts: 'asc' },
                  include: {
                    share_register: {
                      include: {
                        khatian_share: {
                          include: {
                            land_owner: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        })
      }

      const rawContribs: any[] = Array.isArray(app?.nominee_pool?.nominee_pool_contribution)
        ? app.nominee_pool.nominee_pool_contribution
        : []
      const contributions = rawContribs.filter(
        (c) => !c?.status || ['ACTIVE', 'CONSUMED', 'APPROVED'].includes(String(c.status).toUpperCase())
      )

      // 2. Collect unique IDs from share_register / contributions for batch lookup
      const scheduleIds: bigint[] = Array.from(
        new Set(
          contributions
            .map((c) => c?.share_register?.schedule_id)
            .filter((id): id is bigint | number => id !== null && id !== undefined)
            .map((id) => (typeof id === 'bigint' ? id : BigInt(id)))
        )
      )

      const proposalIdSet = new Set<string>(
        contributions
          .map((c) => c?.share_register?.proposal_id)
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      )

      const ownerIds = Array.from(
        new Set(
          [
            app?.nominee_owner_id,
            app?.nominee_pool?.owner_id,
            ...contributions.flatMap((c) => [c?.owner_id, c?.share_register?.owner_id]),
          ].filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )

      const claimIds = Array.from(
        new Set(
          contributions
            .flatMap((c) => [c?.form_i_claim_id, c?.share_register?.claim_id])
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )

      // 3. Batch-fetch plot_schedule (no @relation on claims.share_register)
      const plotSchedules: any[] =
        scheduleIds.length > 0 && typeof db.plot_schedule?.findMany === 'function'
          ? await db.plot_schedule.findMany({
              where: { schedule_id: { in: scheduleIds } },
              include: { mouza: true },
            })
          : []

      for (const ps of plotSchedules) {
        if (typeof ps?.proposal_id === 'string' && ps.proposal_id.trim()) {
          proposalIdSet.add(ps.proposal_id)
        }
      }

      // 4. Batch-fetch acq_proposal, falling back to proj_cd lookup
      const proposalIds = Array.from(proposalIdSet)
      const proposals: any[] =
        proposalIds.length > 0 && typeof db.acq_proposal?.findMany === 'function'
          ? await db.acq_proposal.findMany({
              where: { proposal_id: { in: proposalIds } },
              include: { project: true, area: true, acqu_mode: true },
            })
          : []

      let proposal: any = ctx.proposal || proposals[0] || null
      const projCd = app?.proj_cd || app?.nominee_pool?.proj_cd
      if (!proposal && projCd && typeof db.acq_proposal?.findFirst === 'function') {
        proposal = await db.acq_proposal.findFirst({
          where: { proj_cd: projCd, del_ts: null },
          include: { project: true, area: true, acqu_mode: true },
          orderBy: { entry_ts: 'desc' },
        })
      }

      // 5. Batch-fetch land_owner and form_i_claim records
      const landOwners: any[] =
        ownerIds.length > 0 && typeof db.land_owner?.findMany === 'function'
          ? await db.land_owner.findMany({
              where: { owner_id: { in: ownerIds } },
            })
          : []
      const ownerMap = new Map<string, any>(landOwners.map((o) => [o.owner_id, o]))

      const claims: any[] =
        claimIds.length > 0 && typeof db.form_i_claim?.findMany === 'function'
          ? await db.form_i_claim.findMany({
              where: { id: { in: claimIds } },
              select: {
                id: true,
                claimant_name: true,
                owner_id: true,
                present_address: true,
                permanent_address: true,
                epic_no_enc: true,
              },
            })
          : []
      const claimMap = new Map<string, any>(claims.map((c) => [c.id, c]))
      const primaryClaim = claims[0] || null

      // 6. Merge JSON payloads (form_v_data, form_vi_data, publication_data)
      const formV = {
        ...toJsonObj(app?.form_v_data),
        ...toJsonObj(ctx.form_v_data),
        ...toJsonObj(ctx.form_data),
      }
      const formVI = {
        ...toJsonObj(app?.form_vi_data),
        ...toJsonObj(ctx.form_vi_data),
      }
      const pubData = {
        ...toJsonObj(app?.publication_data),
        ...toJsonObj(ctx.form_data?.publication_data),
      }

      const nomineeOwnerId = app?.nominee_owner_id || app?.nominee_pool?.owner_id
      const landOwner =
        app?.nominee_pool?.land_owner ||
        (nomineeOwnerId ? ownerMap.get(nomineeOwnerId) : null) ||
        null

      const fallbackMineArea =
        app?.project?.project_mines?.find((pm: any) => pm?.mine?.area?.area_en)?.mine?.area || null

      // 7. Resolve contributor / landowner display names
      const ownerNameSet = new Set<string>()
      for (const contrib of contributions) {
        const directOwner = contrib?.owner_id ? ownerMap.get(contrib.owner_id) : null
        const srOwner = contrib?.share_register?.owner_id
          ? ownerMap.get(contrib.share_register.owner_id)
          : null
        const khatianOwner = contrib?.share_register?.khatian_share?.land_owner
        const cId = contrib?.form_i_claim_id || contrib?.share_register?.claim_id
        const claimRec = cId ? claimMap.get(cId) : null

        const resolvedOwnerName = pickStr(
          '',
          directOwner?.full_name,
          srOwner?.full_name,
          khatianOwner?.full_name,
          claimRec?.claimant_name
        )
        if (resolvedOwnerName) {
          ownerNameSet.add(resolvedOwnerName)
        }
      }

      if (ownerNameSet.size === 0) {
        const fallbackOwnerName = pickStr(
          '',
          app?.nominee_pool?.land_owner?.full_name,
          formVI.land_owner_name,
          formVI.LandOwnerName,
          formV.land_owner_name,
          formV.LandOwnerName
        )
        if (fallbackOwnerName) {
          ownerNameSet.add(fallbackOwnerName)
        }
      }

      const landOwnerName = ownerNameSet.size > 0 ? Array.from(ownerNameSet).join(', ') : '—'

      // 8. Compute pooled acreage & possession status
      const contribAcreageSum = contributions.reduce(
        (sum, c) => sum + Number(c?.share_acres ?? 0),
        0
      )
      const pooledAcreage = Number(app?.nominee_pool?.pooled_acreage ?? 0) || contribAcreageSum

      let isUnderPhysicalPossession = '—'
      if (plotSchedules.length > 0) {
        isUnderPhysicalPossession = plotSchedules.every(
          (ps) => String(ps?.poss_status || '').toUpperCase() === 'TAKEN'
        )
          ? 'Yes'
          : 'No'
      }

      // 9. Resolve Voter EPIC / Card No (populate both VoterCardNo & VoterNo for DocxGeneratorEngine)
      let voterNo = pickStr(
        '',
        formV.voter_card_no,
        formV.VoterCardNo,
        formV.voter_no,
        formV.VoterNo,
        formV.epic_no,
        formV.VoterEpicNo
      )
      if (!voterNo && primaryClaim?.epic_no_enc) {
        try {
          voterNo = IdentityCryptoService.decrypt(primaryClaim.epic_no_enc) || ''
        } catch {
          voterNo = ''
        }
      }
      if (!voterNo) voterNo = '—'

      const synopsisPlots = plotSchedules.map((ps) => ({
        PlotNo: getDisplayPlotNo(
          ps,
          ps?.state_lgd ?? ps?.mouza?.state_lgd,
          ps?.mouza_lgd ?? ps?.mouza?.mouza_lgd,
          ps?.plot_ty
        ),
        Mouza: pickStr('—', ps?.mouza?.mouza_en),
        JLNo: pickStr('—', ps?.jl_no, ps?.mouza?.jl_no),
        PossessionStatus: pickStr('PENDING', ps?.poss_status),
      }))

      return {
        fields: {
          ProjectName: pickStr('—', proposal?.project?.projNm, app?.project?.projNm),
          AreaName: pickStr('—', proposal?.area?.area_en, fallbackMineArea?.area_en),
          NomineeName: pickStr(
            '—',
            app?.nominee_name,
            app?.nominee_pool?.nominee_name,
            formV.nominee_name,
            formV.NomineeName
          ),
          NomineeFatherName: pickStr(
            '—',
            formV.nominee_father_name,
            formV.NomineeFatherName,
            formV.father_name,
            formV.FatherName,
            formV.father_husband_name,
            formV.FatherHusbandName
          ),
          PresentAddress: pickStr(
            '—',
            app?.nominee_address,
            formV.present_address,
            formV.PresentAddress,
            formV.nominee_address,
            landOwner?.present_address
          ),
          PermanentAddress: pickStr(
            '—',
            landOwner?.permanent_address,
            formV.permanent_address,
            formV.PermanentAddress,
            app?.nominee_address
          ),
          DateOfBirth: formatDOB(
            app?.nominee_dob ||
              formV.nominee_dob ||
              formV.date_of_birth ||
              formV.DateOfBirth ||
              formV.NomineeDob,
            '—'
          ),
          EducationalPassingYear: pickStr(
            '—',
            formV.educational_passing_year,
            formV.EducationalPassingYear,
            formV.passing_year
          ),
          EducationalInstitute: pickStr(
            '—',
            formV.educational_institute,
            formV.EducationalInstitute,
            formV.institute_name
          ),
          TechnicalQualification: pickStr(
            'None',
            formV.technical_skills,
            formV.technical_qualification,
            formV.TechnicalQualification,
            app?.nominee_education
          ),
          VoterCardNo: voterNo,
          VoterNo: voterNo,
          AadhaarNo: maskAadhaarValue(formV),
          Community: pickStr(
            'General',
            app?.nominee_category,
            formV.nominee_category,
            formV.caste_category,
            formV.Community,
            formV.CommunityCategory
          ),
          TotalLandOffered: formatFixedNumber(pooledAcreage, 4),
          AcquisitionMode: pickStr('—', proposal?.acqu_mode?.aquisition_method),
          PurposeOfAcquisition: pickStr('—', proposal?.purpose_justification),
          LandOwnerName: landOwnerName,
          RelationshipWithNominee: pickStr(
            '—',
            app?.nominee_pool?.relationship_with_landloser,
            formVI.relationship_with_landloser,
            formVI.Relationship,
            formV.relationship_with_landloser,
            formV.RelationWithNominee
          ),
          WebsitePublicationDate: formatPublicationDate(
            app,
            pubData,
            ctx.form_data?.publication_expires_ts
          ),
          IsUnderPhysicalPossession: isUnderPhysicalPossession,
          Status: app ? 'RESOLVED' : 'NOT_FOUND',
        },
        tables: synopsisPlots.length > 0 ? { SynopsisPlotsTable: synopsisPlots } : {},
      }
    } catch (error) {
      console.error('Error resolving FormXIVResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
