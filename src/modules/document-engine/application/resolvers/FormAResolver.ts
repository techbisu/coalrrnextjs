import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import {
  FormAClaimPlotProjection,
  FormAClaimProjection,
  FormAContributionProjection,
  FormALandOwnerProjection,
  FormANomineePoolProjection,
  FormAPlotScheduleProjection,
  IDocumentQueryService,
} from '../queries/IDocumentQueryService'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'
import { formatDOB, formatFixedNumber, maskAadhaar } from '@/lib/utils/formatters'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { FORM_A_CONFIG } from '@/core/config/document-engine.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

interface BuildPlotRowParams {
  slNo: number
  pool: FormANomineePoolProjection
  matchedClaim: FormAClaimProjection | null
  matchedPlot: FormAClaimPlotProjection | null
  contrib: FormAContributionProjection | null
  shareAcres: number
  ownersById: Record<string, FormALandOwnerProjection>
  plotSchedulesByKey: Record<string, FormAPlotScheduleProjection>
  fallbackLandLoserName: string
}

/**
 * FormAResolver — Statutory Form-A Employment Application Form Resolver
 *
 * Form-A captures the statutory nomination of family members for R&R Employment quota
 * in lieu of acquired land plots per CIL R&R Policy rules.
 *
 * Template: src/lib/engines/docx/templates/Form-A-Template.docx
 * Template Code: FORM_A
 */
export class FormAResolver implements IDocumentResolver {
  constructor(
    private readonly queryService?: IDocumentQueryService,
    private readonly storageProvider?: StorageProvider
  ) {}

  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    if (!this.queryService) {
      throw new Error('QueryService not injected into FormAResolver')
    }

    try {
      const cleanId = String(applicationId || '').trim()
      const batch = await this.queryService.getFormAContext(cleanId)

      if (!batch) {
        return {
          fields: {
            ApplicationId: cleanId,
            ApplicationCode: cleanId,
            NomineeName: FORM_A_CONFIG.notAvailableLabel,
            LandLoserName: FORM_A_CONFIG.notAvailableLabel,
            LandOwnerName: FORM_A_CONFIG.notAvailableLabel,
            ApplicationDate: new Date().toLocaleDateString('en-IN'),
            Status: FORM_A_CONFIG.notFoundStatus,
          },
          tables: {
            NomineePlotTable: [],
            NominatedPlots: [],
            Plots: [],
          },
        }
      }

      const { pool, claimsById, ownersById, plotSchedulesByKey } = batch
      const contributions = pool.contributions ?? []
      const formData = (
        context?.form_data && typeof context.form_data === 'object' ? context.form_data : {}
      ) as Record<string, any>

      const targetContributionId = context?.contribution_id
        ? String(context.contribution_id).trim()
        : ''
      const targetContrib = targetContributionId
        ? contributions.find((c) => c.id === targetContributionId) ?? null
        : null

      const getContribClaim = (c: FormAContributionProjection): FormAClaimProjection | null => {
        const claimId = c.form_i_claim_id ?? c.share_register?.claim_id ?? ''
        return claimId ? (claimsById[claimId] ?? null) : null
      }

      const seenClaimIds = new Set<string>()
      const claims: FormAClaimProjection[] = []
      for (const c of contributions) {
        const cl = getContribClaim(c)
        if (cl && !seenClaimIds.has(cl.id)) {
          seenClaimIds.add(cl.id)
          claims.push(cl)
        }
      }
      if (claims.length === 0) {
        claims.push(...Object.values(claimsById))
      }

      const primaryClaim = (targetContrib ? getContribClaim(targetContrib) : null) ?? claims[0] ?? null
      const primaryOwnerId =
        primaryClaim?.owner_id ??
        targetContrib?.share_register?.owner_id ??
        targetContrib?.owner_id ??
        pool.owner_id ??
        null
      const claimOwner =
        (primaryOwnerId ? ownersById[primaryOwnerId] : null) ?? pool.land_owner ?? null

      // Land Loser profile (schema-honest: claims.form_i_claim + master.land_owner + context.form_data)
      const landLoserName =
        primaryClaim?.claimant_name || claimOwner?.full_name || FORM_A_CONFIG.notAvailableLabel
      const landLoserFatherName =
        formData.FatherName ||
        formData.father_name ||
        formData.father_husband_name ||
        FORM_A_CONFIG.notAvailableLabel
      const landLoserPresentAddr =
        primaryClaim?.present_address ||
        claimOwner?.present_address ||
        FORM_A_CONFIG.notAvailableLabel
      const landLoserPermAddr =
        primaryClaim?.permanent_address ||
        claimOwner?.permanent_address ||
        landLoserPresentAddr
      const landLoserEpicNo =
        IdentityCryptoService.decrypt(primaryClaim?.epic_no_enc) || FORM_A_CONFIG.notAvailableLabel
      const landLoserOccupation =
        primaryClaim?.occupation || claimOwner?.occupation || FORM_A_CONFIG.notAvailableLabel

      const rawLast4 = claimOwner?.pan_last4 || pool.nominee_pan_last4
      const landLoserAadhaarNo =
        rawLast4 && String(rawLast4).trim().length >= 4
          ? maskAadhaar(String(rawLast4).trim().toUpperCase())
          : FORM_A_CONFIG.notAvailableLabel

      // Land Loser Passport Photo File Resolution
      const photoDocId = primaryClaim?.photo_doc_id || ''
      let photoBuffer: Buffer | null = null
      if (photoDocId) {
        try {
          const storagePath = await this.queryService.getFileStoragePath(photoDocId)
          if (storagePath) {
            const provider =
              this.storageProvider ??
              (await import('@/infrastructure/di/modules/file.di')).storageProvider
            photoBuffer = await provider.download(storagePath)
          }
        } catch (err) {
          console.warn(
            'Failed to download FormA photo:',
            err instanceof Error ? err.message : String(err)
          )
        }
      }

      const pooledAcreage = Number(pool.pooled_acreage ?? 0)

      // Nominee profile (schema-honest: pool + application + application.form_v_data + context.form_data)
      const app = normalizePoolApplications(pool.application)[0] ?? null
      const formVData = (
        app?.form_v_data && typeof app.form_v_data === 'object' ? app.form_v_data : {}
      ) as Record<string, any>

      const nomineeDisplayName =
        pool.nominee_name || app?.nominee_name || FORM_A_CONFIG.notAvailableLabel
      const nomineeNameUpper =
        nomineeDisplayName !== FORM_A_CONFIG.notAvailableLabel
          ? String(nomineeDisplayName).toUpperCase()
          : FORM_A_CONFIG.notAvailableLabel

      const rawNomineeFather =
        formData.NomineeFatherName ||
        formData.nominee_father_name ||
        formVData.father_husband_name ||
        formVData.father_name ||
        formVData.NomineeFatherName
      const nomineeFatherNameUpper = rawNomineeFather
        ? String(rawNomineeFather).toUpperCase()
        : FORM_A_CONFIG.notAvailableLabel

      const nominationReasonStr =
        formData.NominationReason ||
        formData.nomination_reason ||
        formVData.reason_for_nomination ||
        formVData.nomination_reason ||
        FORM_A_CONFIG.notAvailableLabel

      const rawNomineeDob =
        app?.nominee_dob ||
        formVData.date_of_birth ||
        formData.NomineeDOB ||
        formData.nominee_dob
      const formattedNomineeDob =
        typeof rawNomineeDob === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(rawNomineeDob.trim())
          ? rawNomineeDob.trim()
          : formatDOB(rawNomineeDob, FORM_A_CONFIG.notAvailableLabel)

      const nomineeAddress =
        app?.nominee_address ||
        formVData.present_address ||
        formData.NomineeAddress ||
        formData.nominee_address ||
        FORM_A_CONFIG.notAvailableLabel

      const nomineeGender =
        app?.nominee_gender ||
        formVData.gender ||
        formData.NomineeGender ||
        formData.nominee_gender ||
        FORM_A_CONFIG.notAvailableLabel

      const communityCategory =
        app?.nominee_category ||
        formVData.caste_category ||
        formData.CommunityCategory ||
        FORM_A_CONFIG.defaultCommunityCategory

      const rawNomineePan =
        formData.NomineePanNo ||
        formData.nominee_pan_no ||
        (pool.nominee_pan_last4
          ? `${FORM_A_CONFIG.panMaskPrefix}${pool.nominee_pan_last4}`
          : '')
      const nomineePanNoUpper =
        rawNomineePan &&
        rawNomineePan !== FORM_A_CONFIG.notAvailableLabel &&
        rawNomineePan !== 'null'
          ? String(rawNomineePan).toUpperCase()
          : FORM_A_CONFIG.notAvailableLabel

      // Build nominated plots table rows from batched context using shared helper
      const tableRows: Record<string, any>[] = []
      const mouzaSet = new Set<string>()
      const activeContributions = targetContrib ? [targetContrib] : contributions
      let slIdx = 1

      if (activeContributions.length > 0) {
        const visitedPlotIds = new Set<string>()
        for (const contrib of activeContributions) {
          const matchedClaim = getContribClaim(contrib) ?? primaryClaim
          const claimPlots = matchedClaim?.form_i_claim_plot ?? []

          let matchedPlots: FormAClaimPlotProjection[] = []
          if (contrib.form_i_claim_plot_id) {
            const exact = claimPlots.find((pl) => pl.id === contrib.form_i_claim_plot_id)
            if (exact) matchedPlots = [exact]
          }
          if (matchedPlots.length === 0 && contrib.share_reg_id) {
            matchedPlots = claimPlots.filter((pl) => pl.share_reg_id === contrib.share_reg_id)
          }
          if (matchedPlots.length === 0 && claimPlots.length > 0) {
            matchedPlots = claimPlots.filter((pl) => !visitedPlotIds.has(pl.id))
          }

          if (matchedPlots.length > 0) {
            for (const pl of matchedPlots) {
              visitedPlotIds.add(pl.id)
              const rowShareAcres =
                matchedPlots.length === 1 && Number(contrib.share_acres ?? 0) > 0
                  ? Number(contrib.share_acres)
                  : Number(pl.own_share_acres || contrib.share_acres || 0)

              const row = this.buildPlotRow({
                slNo: slIdx++,
                pool,
                matchedClaim,
                matchedPlot: pl,
                contrib,
                shareAcres: rowShareAcres,
                ownersById,
                plotSchedulesByKey,
                fallbackLandLoserName: landLoserName,
              })
              if (row.MouzaName && row.MouzaName !== FORM_A_CONFIG.notAvailableLabel) {
                mouzaSet.add(row.MouzaName)
              }
              tableRows.push(row)
            }
          } else {
            const row = this.buildPlotRow({
              slNo: slIdx++,
              pool,
              matchedClaim,
              matchedPlot: null,
              contrib,
              shareAcres: Number(contrib.share_acres ?? 0),
              ownersById,
              plotSchedulesByKey,
              fallbackLandLoserName: landLoserName,
            })
            if (row.MouzaName && row.MouzaName !== FORM_A_CONFIG.notAvailableLabel) {
              mouzaSet.add(row.MouzaName)
            }
            tableRows.push(row)
          }
        }
      } else {
        const activeClaims = targetContrib && primaryClaim ? [primaryClaim] : claims
        for (const claim of activeClaims) {
          for (const pl of claim.form_i_claim_plot ?? []) {
            const row = this.buildPlotRow({
              slNo: slIdx++,
              pool,
              matchedClaim: claim,
              matchedPlot: pl,
              contrib: null,
              shareAcres: Number(pl.own_share_acres ?? 0),
              ownersById,
              plotSchedulesByKey,
              fallbackLandLoserName: landLoserName,
            })
            if (row.MouzaName && row.MouzaName !== FORM_A_CONFIG.notAvailableLabel) {
              mouzaSet.add(row.MouzaName)
            }
            tableRows.push(row)
          }
        }
      }

      const allMouzasStr =
        Array.from(mouzaSet).filter(Boolean).join(', ') || FORM_A_CONFIG.notAvailableLabel

      const directPurchaseRefs = Array.from(
        new Set(
          tableRows
            .map((r) => r.DirectPurchaseReference)
            .filter(
              (ref) =>
                ref &&
                ref !== FORM_A_CONFIG.emptyRefLabel &&
                ref !== FORM_A_CONFIG.notAvailableLabel
            )
        )
      )
      const cbaLaRefs = Array.from(
        new Set(
          tableRows
            .map((r) => r.CBALAReference)
            .filter(
              (ref) =>
                ref &&
                ref !== FORM_A_CONFIG.emptyRefLabel &&
                ref !== FORM_A_CONFIG.notAvailableLabel
            )
        )
      )

      const offeredAreaVal = targetContrib ? Number(targetContrib.share_acres ?? 0) : pooledAcreage
      const formattedOfferedArea = formatFixedNumber(offeredAreaVal, FORM_A_CONFIG.areaDecimals)
      const formattedPooledArea = formatFixedNumber(pooledAcreage, FORM_A_CONFIG.areaDecimals)

      return {
        fields: {
          ApplicationId: pool.pool_id,
          ApplicationCode: app?.application_code || pool.pool_id,
          ApplicantPhoto: photoBuffer || null,
          LandLoserName: landLoserName,
          FatherName: landLoserFatherName,
          PresentAddress: landLoserPresentAddr,
          PermanentAddress: landLoserPermAddr,
          VoterCardNo: landLoserEpicNo,
          VoterNo: landLoserEpicNo,
          VoterId: landLoserEpicNo,
          AadhaarNo: landLoserAadhaarNo,
          Occupation: landLoserOccupation,
          SlNo: 1,
          NomineeName: nomineeDisplayName,
          NomineeBlockName: nomineeNameUpper,
          LandOwnerName: landLoserName,
          RelationWithNominee:
            pool.relationship_with_landloser || FORM_A_CONFIG.notAvailableLabel,
          MouzaName: allMouzasStr,
          DirectPurchaseReference:
            directPurchaseRefs.length > 0
              ? directPurchaseRefs.join(', ')
              : FORM_A_CONFIG.emptyRefLabel,
          CBALAReference:
            cbaLaRefs.length > 0 ? cbaLaRefs.join(', ') : FORM_A_CONFIG.emptyRefLabel,
          Remarks: FORM_A_CONFIG.emptyRefLabel,
          TotalOfferedArea: formattedOfferedArea,
          GrandTotalLand: formattedOfferedArea,
          TotalPooledArea: formattedPooledArea,
          NomineeFatherName: nomineeFatherNameUpper,
          NomineeDOB: formattedNomineeDob,
          NomineeAddress: nomineeAddress,
          NomineeGender: nomineeGender,
          CommunityCategory: communityCategory,
          NomineePanNo: nomineePanNoUpper,
          NominationReason: nominationReasonStr,
        },
        tables: {
          NominatedPlots: tableRows,
          Plots: tableRows,
          NomineePlotTable: tableRows,
        },
      }
    } catch (err: unknown) {
      console.error(
        'Error resolving FormAResolver:',
        err instanceof Error ? err.message : String(err)
      )
      return {
        fields: {
          ApplicantPhoto: '',
          LandLoserName: FORM_A_CONFIG.notAvailableLabel,
          FatherName: FORM_A_CONFIG.notAvailableLabel,
          PresentAddress: FORM_A_CONFIG.notAvailableLabel,
          PermanentAddress: FORM_A_CONFIG.notAvailableLabel,
          VoterCardNo: FORM_A_CONFIG.notAvailableLabel,
          VoterNo: FORM_A_CONFIG.notAvailableLabel,
          VoterId: FORM_A_CONFIG.notAvailableLabel,
          AadhaarNo: FORM_A_CONFIG.notAvailableLabel,
          Occupation: FORM_A_CONFIG.notAvailableLabel,
          SlNo: 1,
          NomineeName: FORM_A_CONFIG.errorNomineeLabel,
          NomineeBlockName: FORM_A_CONFIG.notAvailableLabel,
          LandOwnerName: FORM_A_CONFIG.notAvailableLabel,
          RelationWithNominee: FORM_A_CONFIG.notAvailableLabel,
          MouzaName: FORM_A_CONFIG.notAvailableLabel,
          DirectPurchaseReference: FORM_A_CONFIG.emptyRefLabel,
          CBALAReference: FORM_A_CONFIG.emptyRefLabel,
          Remarks: FORM_A_CONFIG.emptyRefLabel,
          TotalOfferedArea: formatFixedNumber(0, FORM_A_CONFIG.areaDecimals),
          GrandTotalLand: formatFixedNumber(0, FORM_A_CONFIG.areaDecimals),
          TotalPooledArea: formatFixedNumber(0, FORM_A_CONFIG.areaDecimals),
          NomineeFatherName: FORM_A_CONFIG.notAvailableLabel,
          NomineeDOB: FORM_A_CONFIG.notAvailableLabel,
          NomineeAddress: FORM_A_CONFIG.notAvailableLabel,
          NomineeGender: FORM_A_CONFIG.notAvailableLabel,
          CommunityCategory: FORM_A_CONFIG.defaultCommunityCategory,
          NomineePanNo: FORM_A_CONFIG.notAvailableLabel,
          NominationReason: FORM_A_CONFIG.notAvailableLabel,
        },
        tables: {
          NominatedPlots: [],
          Plots: [],
          NomineePlotTable: [],
        },
      }
    }
  }

  private buildPlotRow(params: BuildPlotRowParams): Record<string, any> {
    const {
      slNo,
      pool,
      matchedClaim,
      matchedPlot,
      contrib,
      shareAcres,
      ownersById,
      plotSchedulesByKey,
      fallbackLandLoserName,
    } = params

    const scheduleIdKey = contrib?.share_register?.schedule_id ?? matchedPlot?.plot_schedule_id
    const plotIdKey = contrib?.share_register?.plot_id ?? matchedPlot?.plot_id ?? contrib?.plot_id
    const rawPlotNo = matchedPlot?.plot_no ?? ''

    const schedule =
      (scheduleIdKey ? plotSchedulesByKey[`schedule:${scheduleIdKey}`] : undefined) ??
      (plotIdKey ? plotSchedulesByKey[`plot_id:${plotIdKey}`] : undefined) ??
      (rawPlotNo ? plotSchedulesByKey[`plot_no:${rawPlotNo}`] : undefined) ??
      null

    const sourcePlotNo = rawPlotNo || schedule?.plot_no || schedule?.plot_number || ''
    const displayPlotNo = schedule?.plot_number
      ? schedule.plot_number
      : sourcePlotNo
      ? getDisplayPlotNo(
          sourcePlotNo,
          schedule?.state_lgd,
          schedule?.mouza_lgd,
          schedule?.plot_ty ?? matchedPlot?.khatian_type
        )
      : FORM_A_CONFIG.notAvailableLabel

    const mouzaName = schedule?.mouza?.mouza_en || FORM_A_CONFIG.notAvailableLabel
    const khatianNo = matchedPlot?.khatian_no || FORM_A_CONFIG.notAvailableLabel

    const totalPlotAreaVal = formatFixedNumber(
      matchedPlot?.total_ror_area ?? schedule?.total_ror_area ?? shareAcres,
      FORM_A_CONFIG.areaDecimals
    )
    const ownShareAreaVal = formatFixedNumber(
      matchedPlot?.own_share_acres ?? shareAcres,
      FORM_A_CONFIG.areaDecimals
    )
    const formattedShareArea = formatFixedNumber(shareAcres, FORM_A_CONFIG.areaDecimals)

    const rawOwnershipSource = matchedClaim?.ownership_source
    const ownershipSourceLabel =
      (rawOwnershipSource && FORM_A_CONFIG.ownershipSourceLabels[rawOwnershipSource]) ||
      rawOwnershipSource ||
      FORM_A_CONFIG.notAvailableLabel

    const ownershipReference =
      matchedPlot?.link_deed_no ||
      matchedPlot?.khatian_no ||
      (rawOwnershipSource && FORM_A_CONFIG.ownershipReferenceDefaults[rawOwnershipSource]) ||
      FORM_A_CONFIG.emptyRefLabel

    const acqModeId =
      schedule?.acq_proposal?.acq_mode_id ?? contrib?.share_register?.acq_mode_id ?? null
    const dbMethod = schedule?.acq_proposal?.acqu_mode?.aquisition_method?.trim()
    const configMethod =
      acqModeId != null ? FORM_A_CONFIG.acqModeReferenceLabels[Number(acqModeId)] : undefined
    const proposalNo = schedule?.acq_proposal?.proposal_no?.trim()
    const baseAcqLabel = dbMethod || configMethod || ''
    const acqRefLabel =
      proposalNo && baseAcqLabel
        ? `${baseAcqLabel} (${proposalNo})`
        : proposalNo || baseAcqLabel || FORM_A_CONFIG.emptyRefLabel

    let directPurchaseArea: string = FORM_A_CONFIG.emptyRefLabel
    let cbaArea: string = FORM_A_CONFIG.emptyRefLabel
    let laArea: string = FORM_A_CONFIG.emptyRefLabel
    let directPurchaseRef: string = FORM_A_CONFIG.emptyRefLabel
    let cbaLaRef: string = FORM_A_CONFIG.emptyRefLabel

    if (acqModeId === ACQ_MODE_ID.CBA) {
      cbaArea = formattedShareArea
      cbaLaRef = acqRefLabel
    } else if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === ACQ_MODE_ID.LA_ACT_1948) {
      laArea = formattedShareArea
      cbaLaRef = acqRefLabel
    } else if (acqModeId != null) {
      directPurchaseArea = formattedShareArea
      directPurchaseRef = acqRefLabel
    }

    const rowOwnerId =
      matchedClaim?.owner_id ?? contrib?.share_register?.owner_id ?? contrib?.owner_id ?? null
    const plotOwnerProfile = rowOwnerId ? ownersById[rowOwnerId] : null
    const plotOwnerName =
      plotOwnerProfile?.full_name || matchedClaim?.claimant_name || fallbackLandLoserName

    return {
      SlNo: slNo,
      NomineeName: pool.nominee_name || FORM_A_CONFIG.notAvailableLabel,
      LandOwnerName: plotOwnerName,
      RelationWithNominee: pool.relationship_with_landloser || FORM_A_CONFIG.notAvailableLabel,
      MouzaName: mouzaName,
      PlotNumber: displayPlotNo,
      PlotNo: displayPlotNo,
      TotalPlotArea: totalPlotAreaVal,
      KhatianNo: khatianNo,
      OwnShareArea: ownShareAreaVal,
      OwnershipSource: ownershipSourceLabel,
      OwnershipReference: ownershipReference,
      DirectPurchaseArea: directPurchaseArea,
      CBAArea: cbaArea,
      LAArea: laArea,
      TotalArea: formattedShareArea,
      DirectPurchaseReference: directPurchaseRef,
      CBALAReference: cbaLaRef,
      Remarks: FORM_A_CONFIG.emptyRefLabel,
    }
  }
}
