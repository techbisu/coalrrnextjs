import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import {
  FormBClaimPlotProjection,
  FormBClaimProjection,
  FormBContributionProjection,
  FormBLandOwnerProjection,
  FormBPlotScheduleProjection,
  FormBProposalProjection,
  IDocumentQueryService,
} from '../queries/IDocumentQueryService'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { parseTimestamp } from '@/shared/utils/epoch'
import { formatDOB, formatFixedNumber } from '@/lib/utils/formatters'
import { FORM_B_CONFIG } from '@/core/config/document-engine.config'

interface BuildFormBPlotRowParams {
  serialNo: number
  matchedClaim: FormBClaimProjection | null
  matchedPlot: FormBClaimPlotProjection | null
  contrib: FormBContributionProjection | null
  schedule: FormBPlotScheduleProjection | null
  proposal: FormBProposalProjection | null
  ownersById: Record<string, FormBLandOwnerProjection>
  fallbackLandOwnerNames: string
  shareAcres: number
}

interface BuiltFormBPlotRow {
  row: Record<string, string>
  offeredArea: number
  possessedArea: number
}

/**
 * FormBResolver — Statutory Form-B Certificate of Possession of Land by Colliery / Unit
 *
 * Implements CIL R&R Policy / ECL SOP Form-B aligned with Form-B-Template.docx:
 * - Consumes IDocumentQueryService.getFormBContext via constructor DI (zero direct Prisma calls)
 * - Emits all 36 template placeholders + `{#Plots}...{/Plots}` loop rows
 * - Uses FORM_B_CONFIG & ACQ_MODE_ID for mode classification and statutory defaults
 */
export class FormBResolver implements IDocumentResolver {
  constructor(private readonly queryService?: IDocumentQueryService) {}

  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    if (!this.queryService) {
      throw new Error('QueryService not injected into FormBResolver')
    }

    const rawContext = context && typeof context === 'object' ? context : {}
    const nestedFormData =
      rawContext.form_data && typeof rawContext.form_data === 'object'
        ? (rawContext.form_data as Record<string, any>)
        : {}
    const formData: Record<string, any> = { ...rawContext, ...nestedFormData }

    try {
      const cleanId = String(applicationId || '').trim()
      const batch = await this.queryService.getFormBContext(cleanId)

      if (!batch) {
        return this.buildEmptyResult(FORM_B_CONFIG.notFoundStatus, formData)
      }

      const {
        application,
        pool,
        claimsById,
        ownersById,
        proposal,
        plotSchedulesByKey,
        possessionRecord,
        grievances,
      } = batch

      const project = proposal?.project ?? application?.project ?? pool?.project ?? null
      const unitLabel =
        proposal?.mine?.mine_en ||
        project?.proj_nm ||
        proposal?.mine_cd ||
        proposal?.proj_cd ||
        application?.proj_cd ||
        pool?.proj_cd ||
        ''
      const areaLabel = proposal?.area?.area_en || proposal?.area_cd || ''
      const unitName =
        unitLabel && areaLabel
          ? `${unitLabel} / ${areaLabel}`
          : unitLabel || areaLabel || FORM_B_CONFIG.emptyRefLabel

      const nomineeName =
        this.pickNonEmpty(
          application?.nominee_name,
          pool?.nominee_name,
          formData.NomineeName,
          formData.nominee_name
        ) ?? FORM_B_CONFIG.notAvailableLabel

      const contributions = pool?.contributions ?? []
      const getContribClaim = (c: FormBContributionProjection): FormBClaimProjection | null => {
        const claimId = c.form_i_claim_id ?? c.share_register?.claim_id ?? ''
        return claimId ? (claimsById[claimId] ?? null) : null
      }

      const ownerNames = new Set<string>()
      for (const c of contributions) {
        const cl = getContribClaim(c)
        const ownerId = c.owner_id ?? c.share_register?.owner_id ?? cl?.owner_id ?? null
        const name = (ownerId ? ownersById[ownerId]?.full_name : null) ?? cl?.claimant_name ?? null
        if (name && name.trim()) {
          ownerNames.add(name.trim())
        }
      }
      for (const cl of Object.values(claimsById)) {
        const name =
          (cl.owner_id ? ownersById[cl.owner_id]?.full_name : null) ?? cl.claimant_name ?? null
        if (name && name.trim()) {
          ownerNames.add(name.trim())
        }
      }
      if (pool?.land_owner?.full_name?.trim()) {
        ownerNames.add(pool.land_owner.full_name.trim())
      }
      if (ownerNames.size === 0) {
        for (const o of Object.values(ownersById)) {
          if (o.full_name?.trim()) {
            ownerNames.add(o.full_name.trim())
          }
        }
      }

      const landOwnerNames =
        ownerNames.size > 0
          ? Array.from(ownerNames).join(', ')
          : this.pickNonEmpty(
              formData.LandOwnerNames,
              formData.landloser_name,
              formData.owner_name
            ) ?? FORM_B_CONFIG.notAvailableLabel

      // Build claim-plot lookup maps for schedule-based fallback matching
      const claimPlotsByScheduleId = new Map<
        string,
        { claim: FormBClaimProjection; plot: FormBClaimPlotProjection }
      >()
      const claimPlotsByPlotId = new Map<
        string,
        { claim: FormBClaimProjection; plot: FormBClaimPlotProjection }
      >()
      const claimPlotsByPlotNo = new Map<
        string,
        { claim: FormBClaimProjection; plot: FormBClaimPlotProjection }
      >()
      for (const cl of Object.values(claimsById)) {
        for (const pl of cl.form_i_claim_plot ?? []) {
          if (pl.plot_schedule_id && !claimPlotsByScheduleId.has(pl.plot_schedule_id)) {
            claimPlotsByScheduleId.set(pl.plot_schedule_id, { claim: cl, plot: pl })
          }
          if (pl.plot_id && !claimPlotsByPlotId.has(pl.plot_id)) {
            claimPlotsByPlotId.set(pl.plot_id, { claim: cl, plot: pl })
          }
          if (pl.plot_no && !claimPlotsByPlotNo.has(pl.plot_no)) {
            claimPlotsByPlotNo.set(pl.plot_no, { claim: cl, plot: pl })
          }
        }
      }

      const plotRows: Array<Record<string, string>> = []
      let totalOfferedAreaNum = 0
      let totalPossessedAreaNum = 0
      let serialNo = 1

      if (contributions.length > 0) {
        const visitedPlotIds = new Set<string>()
        for (const contrib of contributions) {
          const matchedClaim = getContribClaim(contrib)
          const claimPlots = matchedClaim?.form_i_claim_plot ?? []

          let matchedPlots: FormBClaimPlotProjection[] = []
          if (contrib.form_i_claim_plot_id) {
            const exact = claimPlots.find((pl) => pl.id === contrib.form_i_claim_plot_id)
            if (exact) matchedPlots = [exact]
          }
          if (matchedPlots.length === 0 && contrib.share_reg_id) {
            matchedPlots = claimPlots.filter((pl) => pl.share_reg_id === contrib.share_reg_id)
          }
          if (matchedPlots.length === 0 && contrib.share_register?.schedule_id) {
            matchedPlots = claimPlots.filter(
              (pl) => pl.plot_schedule_id === contrib.share_register?.schedule_id
            )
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

              const schedule = this.findScheduleForPlot(
                plotSchedulesByKey,
                contrib.share_register?.schedule_id ?? pl.plot_schedule_id,
                contrib.share_register?.plot_id ?? pl.plot_id ?? contrib.plot_id,
                pl.plot_no
              )
              const built = this.buildFormBPlotRow({
                serialNo: serialNo++,
                matchedClaim,
                matchedPlot: pl,
                contrib,
                schedule,
                proposal,
                ownersById,
                fallbackLandOwnerNames: landOwnerNames,
                shareAcres: rowShareAcres,
              })
              plotRows.push(built.row)
              totalOfferedAreaNum += built.offeredArea
              totalPossessedAreaNum += built.possessedArea
            }
          } else {
            const schedule = this.findScheduleForPlot(
              plotSchedulesByKey,
              contrib.share_register?.schedule_id,
              contrib.share_register?.plot_id ?? contrib.plot_id,
              null
            )
            const built = this.buildFormBPlotRow({
              serialNo: serialNo++,
              matchedClaim,
              matchedPlot: null,
              contrib,
              schedule,
              proposal,
              ownersById,
              fallbackLandOwnerNames: landOwnerNames,
              shareAcres: Number(contrib.share_acres ?? 0),
            })
            plotRows.push(built.row)
            totalOfferedAreaNum += built.offeredArea
            totalPossessedAreaNum += built.possessedArea
          }
        }
      } else {
        const uniqueScheduleMap = new Map<string, FormBPlotScheduleProjection>()
        for (const ps of Object.values(plotSchedulesByKey)) {
          if (!uniqueScheduleMap.has(ps.schedule_id)) {
            uniqueScheduleMap.set(ps.schedule_id, ps)
          }
        }
        const allSchedules = Array.from(uniqueScheduleMap.values())
        const proposalSchedules = proposal
          ? allSchedules.filter((ps) => ps.proposal_id === proposal.proposal_id)
          : allSchedules
        const activeSchedules =
          proposalSchedules.length > 0 ? proposalSchedules : allSchedules

        if (activeSchedules.length > 0) {
          for (const ps of activeSchedules) {
            const claimMatch =
              claimPlotsByScheduleId.get(ps.schedule_id) ??
              (ps.plot_id ? claimPlotsByPlotId.get(ps.plot_id) : undefined) ??
              (ps.plot_no ? claimPlotsByPlotNo.get(ps.plot_no) : undefined)

            const built = this.buildFormBPlotRow({
              serialNo: serialNo++,
              matchedClaim: claimMatch?.claim ?? null,
              matchedPlot: claimMatch?.plot ?? null,
              contrib: null,
              schedule: ps,
              proposal,
              ownersById,
              fallbackLandOwnerNames: landOwnerNames,
              shareAcres: Number(ps.total_poss_area ?? ps.to_be_acquired_area ?? 0),
            })
            plotRows.push(built.row)
            totalOfferedAreaNum += built.offeredArea
            totalPossessedAreaNum += built.possessedArea
          }
        } else {
          for (const cl of Object.values(claimsById)) {
            for (const pl of cl.form_i_claim_plot ?? []) {
              const built = this.buildFormBPlotRow({
                serialNo: serialNo++,
                matchedClaim: cl,
                matchedPlot: pl,
                contrib: null,
                schedule: null,
                proposal,
                ownersById,
                fallbackLandOwnerNames: landOwnerNames,
                shareAcres: Number(pl.own_share_acres ?? 0),
              })
              plotRows.push(built.row)
              totalOfferedAreaNum += built.offeredArea
              totalPossessedAreaNum += built.possessedArea
            }
          }
        }
      }

      const effectiveOfferedArea =
        totalOfferedAreaNum > 0 ? totalOfferedAreaNum : Number(pool?.pooled_acreage ?? 0)
      const possessedAreaStr = formatFixedNumber(
        totalPossessedAreaNum,
        FORM_B_CONFIG.areaDecimals
      )
      const totalLandOfferedStr = formatFixedNumber(
        effectiveOfferedArea,
        FORM_B_CONFIG.areaDecimals
      )

      const acquisitionApprovalRef =
        proposal?.cmd_admin_approval_ref ||
        proposal?.pr_scheme_ref_no ||
        proposal?.proposal_no ||
        FORM_B_CONFIG.emptyRefLabel

      const totalApprovedAreaNum = Number(
        proposal?.tot_aprv_area ??
          proposal?.tot_acq_area ??
          pool?.pooled_acreage ??
          totalPossessedAreaNum ??
          0
      )
      const empProposedCount =
        proposal?.employment_proposed_count != null
          ? Number(proposal.employment_proposed_count)
          : pool?.threshold_met
          ? 1
          : 0
      const approvedLandArea = `${formatFixedNumber(
        totalApprovedAreaNum,
        FORM_B_CONFIG.areaDecimals
      )} acres | ${empProposedCount} employment`

      const proposalAcqModeId = proposal?.acq_mode_id ?? null
      const dbModeLabel = proposal?.acqu_mode?.aquisition_method?.trim()
      const configModeLabel =
        proposalAcqModeId != null
          ? FORM_B_CONFIG.acqModeReferenceLabels[Number(proposalAcqModeId)]
          : undefined
      const modeLabel =
        dbModeLabel || configModeLabel || FORM_B_CONFIG.defaultAcquisitionModeLabel
      const gazetteRef =
        proposal?.gazette_s9_ref ||
        proposal?.gazette_s11_ref ||
        proposal?.gazette_s7_ref ||
        proposal?.gazette_s4_ref ||
        proposal?.state_la_ref ||
        ''
      const acquisitionMode = gazetteRef ? `${modeLabel} (${gazetteRef})` : modeLabel

      const dbPackageDealRef =
        proposal?.employment_system === FORM_B_CONFIG.packageDealSystemCode
          ? proposal.pr_scheme_ref_no || FORM_B_CONFIG.defaultPackageDealApprovedRef
          : FORM_B_CONFIG.defaultPackageDealNoRef
      const packageDealReference =
        this.pickNonEmpty(formData.PackageDealReference) ?? dbPackageDealRef

      const relaxationReference =
        this.pickNonEmpty(formData.RelaxationReference) ?? FORM_B_CONFIG.defaultRelaxationNoRef

      const pubData = (application?.publication_data ?? {}) as Record<string, any>
      const websitePublicationDate = this.formatDateField(
        proposal?.notification_dt ??
          pubData.published_at ??
          pubData.published_ts ??
          pubData.publication_date ??
          possessionRecord?.client_ts,
        FORM_B_CONFIG.emptyRefLabel
      )

      const acquisitionPurpose =
        proposal?.purpose_justification || FORM_B_CONFIG.defaultAcquisitionPurpose

      let dbObjectionStatus: string = FORM_B_CONFIG.defaultObjectionStatus
      if (grievances.length > 0) {
        const openCount = grievances.filter(
          (g) => g.capa_status !== 'RESOLVED' && g.capa_status !== 'CLOSED'
        ).length
        const resolvedCount = grievances.length - openCount
        dbObjectionStatus =
          openCount > 0
            ? `${openCount} objection(s) pending (${resolvedCount} resolved)`
            : `${resolvedCount} objection(s) received and resolved (Nil pending)`
      }
      const objectionStatus =
        this.pickNonEmpty(formData.ObjectionStatus) ?? dbObjectionStatus

      let deedNumber: string = FORM_B_CONFIG.notAvailableLabel
      if (proposal?.deed_reg_no) {
        const deedDateStr = this.formatDateField(proposal.deed_reg_dt, '')
        deedNumber = deedDateStr
          ? `${proposal.deed_reg_no} dt. ${deedDateStr}`
          : proposal.deed_reg_no
      } else if (possessionRecord?.deed_reference) {
        deedNumber = possessionRecord.deed_reference
      }

      const physicalPossessionDate = this.formatDateField(
        possessionRecord?.taken_ts ?? possessionRecord?.collector_signed_date,
        FORM_B_CONFIG.emptyRefLabel
      )

      const dbMutationStatus = proposal?.mutation_order_no
        ? (() => {
            const mutDt = this.formatDateField(proposal.mutation_dt, '')
            return mutDt
              ? `${proposal.mutation_order_no} dt. ${mutDt}`
              : proposal.mutation_order_no
          })()
        : FORM_B_CONFIG.defaultMutationStatus

      const workingAreaStatus =
        this.pickNonEmpty(formData.WorkingAreaStatus) ??
        FORM_B_CONFIG.defaultWorkingAreaStatus
      const previousAcquisitionStatus =
        this.pickNonEmpty(formData.PreviousAcquisitionStatus) ??
        FORM_B_CONFIG.defaultPreviousAcquisitionStatus
      const erstwhileManagementStatus =
        this.pickNonEmpty(formData.ErstwhileManagementStatus) ??
        FORM_B_CONFIG.defaultErstwhileManagementStatus
      const nationalizationDamageStatus =
        this.pickNonEmpty(formData.NationalizationDamageStatus) ??
        FORM_B_CONFIG.defaultNationalizationDamageStatus
      const stateGovernmentLandStatus =
        this.pickNonEmpty(formData.StateGovernmentLandStatus) ??
        FORM_B_CONFIG.defaultStateGovernmentLandStatus
      const mutationStatus = this.pickNonEmpty(formData.MutationStatus) ?? dbMutationStatus
      const landInventoryStatus =
        this.pickNonEmpty(formData.LandInventoryStatus) ??
        FORM_B_CONFIG.defaultLandInventoryStatus

      return {
        fields: {
          UnitName: unitName,
          NomineeName: nomineeName,
          LandOwnerNames: landOwnerNames,
          AcquisitionApprovalRef: acquisitionApprovalRef,
          ApprovedLandArea: approvedLandArea,
          AcquisitionMode: acquisitionMode,
          PackageDealReference: packageDealReference,
          RelaxationReference: relaxationReference,
          Plots: plotRows,
          PossessedArea: possessedAreaStr,
          TotalLandOffered: totalLandOfferedStr,
          WebsitePublicationDate: websitePublicationDate,
          AcquisitionPurpose: acquisitionPurpose,
          ObjectionStatus: objectionStatus,
          DeedNumber: deedNumber,
          PhysicalPossessionDate: physicalPossessionDate,
          WorkingAreaStatus: workingAreaStatus,
          PreviousAcquisitionStatus: previousAcquisitionStatus,
          ErstwhileManagementStatus: erstwhileManagementStatus,
          NationalizationDamageStatus: nationalizationDamageStatus,
          StateGovernmentLandStatus: stateGovernmentLandStatus,
          MutationStatus: mutationStatus,
          LandInventoryStatus: landInventoryStatus,
          LandClerkSignature: '',
          SurveyorSignature: '',
          ManagerSignature: '',
          AgentSignature: '',
          Status:
            possessionRecord?.status ||
            proposal?.overall_status ||
            application?.state ||
            FORM_B_CONFIG.verifiedStatus,
        },
        tables: {
          Plots: plotRows,
        },
      }
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : FORM_B_CONFIG.errorMessageFallback
      console.error('Error resolving FormBResolver:', errorMessage)
      return this.buildEmptyResult(FORM_B_CONFIG.errorStatus, formData, errorMessage)
    }
  }

  private buildEmptyResult(
    status: string,
    formData: Record<string, any>,
    errorMessage?: string
  ): DocumentResolverResult {
    const fields: Record<string, unknown> = {
      UnitName: FORM_B_CONFIG.emptyRefLabel,
      NomineeName: FORM_B_CONFIG.notAvailableLabel,
      LandOwnerNames: FORM_B_CONFIG.notAvailableLabel,
      AcquisitionApprovalRef: FORM_B_CONFIG.emptyRefLabel,
      ApprovedLandArea: FORM_B_CONFIG.notAvailableLabel,
      AcquisitionMode: FORM_B_CONFIG.defaultAcquisitionModeLabel,
      PackageDealReference:
        this.pickNonEmpty(formData.PackageDealReference) ?? FORM_B_CONFIG.defaultPackageDealNoRef,
      RelaxationReference:
        this.pickNonEmpty(formData.RelaxationReference) ?? FORM_B_CONFIG.defaultRelaxationNoRef,
      Plots: [],
      PossessedArea: formatFixedNumber(0, FORM_B_CONFIG.areaDecimals),
      TotalLandOffered: formatFixedNumber(0, FORM_B_CONFIG.areaDecimals),
      WebsitePublicationDate: FORM_B_CONFIG.emptyRefLabel,
      AcquisitionPurpose: FORM_B_CONFIG.defaultAcquisitionPurpose,
      ObjectionStatus:
        this.pickNonEmpty(formData.ObjectionStatus) ?? FORM_B_CONFIG.defaultObjectionStatus,
      DeedNumber: FORM_B_CONFIG.notAvailableLabel,
      PhysicalPossessionDate: FORM_B_CONFIG.emptyRefLabel,
      WorkingAreaStatus:
        this.pickNonEmpty(formData.WorkingAreaStatus) ?? FORM_B_CONFIG.defaultWorkingAreaStatus,
      PreviousAcquisitionStatus:
        this.pickNonEmpty(formData.PreviousAcquisitionStatus) ??
        FORM_B_CONFIG.defaultPreviousAcquisitionStatus,
      ErstwhileManagementStatus:
        this.pickNonEmpty(formData.ErstwhileManagementStatus) ??
        FORM_B_CONFIG.defaultErstwhileManagementStatus,
      NationalizationDamageStatus:
        this.pickNonEmpty(formData.NationalizationDamageStatus) ??
        FORM_B_CONFIG.defaultNationalizationDamageStatus,
      StateGovernmentLandStatus:
        this.pickNonEmpty(formData.StateGovernmentLandStatus) ??
        FORM_B_CONFIG.defaultStateGovernmentLandStatus,
      MutationStatus:
        this.pickNonEmpty(formData.MutationStatus) ?? FORM_B_CONFIG.defaultMutationStatus,
      LandInventoryStatus:
        this.pickNonEmpty(formData.LandInventoryStatus) ??
        FORM_B_CONFIG.defaultLandInventoryStatus,
      LandClerkSignature: '',
      SurveyorSignature: '',
      ManagerSignature: '',
      AgentSignature: '',
      Status: status,
    }
    if (errorMessage) {
      fields.Error = errorMessage
    }
    return {
      fields,
      tables: {
        Plots: [],
      },
    }
  }

  private findScheduleForPlot(
    plotSchedulesByKey: Record<string, FormBPlotScheduleProjection>,
    scheduleId?: string | null,
    plotId?: string | null,
    plotNo?: string | null
  ): FormBPlotScheduleProjection | null {
    return (
      (scheduleId ? plotSchedulesByKey[`schedule:${scheduleId}`] : undefined) ??
      (plotId ? plotSchedulesByKey[`plot_id:${plotId}`] : undefined) ??
      (plotNo ? plotSchedulesByKey[`plot_no:${plotNo}`] : undefined) ??
      null
    )
  }

  private buildFormBPlotRow(params: BuildFormBPlotRowParams): BuiltFormBPlotRow {
    const {
      serialNo,
      matchedClaim,
      matchedPlot,
      contrib,
      schedule,
      proposal,
      ownersById,
      fallbackLandOwnerNames,
      shareAcres,
    } = params

    const rowOwnerId =
      matchedClaim?.owner_id ??
      contrib?.share_register?.owner_id ??
      contrib?.owner_id ??
      null
    const ownerProfile = rowOwnerId ? ownersById[rowOwnerId] : null
    const landLoserName =
      ownerProfile?.full_name || matchedClaim?.claimant_name || fallbackLandOwnerNames

    const mouzaName = schedule?.mouza?.mouza_en || FORM_B_CONFIG.emptyRefLabel

    const sourcePlotNo = matchedPlot?.plot_no || schedule?.plot_no || schedule?.plot_number || ''
    const displayPlotNo =
      schedule?.plot_number && /^(LR|RS|CS)\s/i.test(schedule.plot_number.trim())
        ? schedule.plot_number.trim()
        : sourcePlotNo
        ? getDisplayPlotNo(
            sourcePlotNo,
            schedule?.state_lgd,
            schedule?.mouza_lgd,
            schedule?.plot_ty ?? matchedPlot?.khatian_type
          )
        : FORM_B_CONFIG.emptyRefLabel

    const totalAreaNum = contrib
      ? Number(matchedPlot?.total_ror_area ?? schedule?.total_ror_area ?? shareAcres ?? 0)
      : Number(schedule?.total_ror_area || schedule?.to_be_acquired_area || shareAcres || 0)

    const approvedAreaNum = contrib
      ? Number(schedule?.to_be_acquired_area ?? matchedPlot?.own_share_acres ?? shareAcres ?? 0)
      : Number(schedule?.to_be_acquired_area || schedule?.total_ror_area || shareAcres || 0)

    const possessedAreaNum = contrib
      ? shareAcres
      : Number(
          schedule?.total_poss_area ??
            schedule?.to_be_acquired_area ??
            schedule?.total_ror_area ??
            shareAcres ??
            0
        )

    const offeredAreaNum = contrib ? shareAcres : approvedAreaNum

    const jlNo = schedule?.jl_no ?? schedule?.mouza?.jl_no ?? null
    const khatianNo =
      matchedPlot?.khatian_no || (jlNo ? `JL ${jlNo}` : FORM_B_CONFIG.emptyRefLabel)

    const acqModeId =
      contrib?.share_register?.acq_mode_id ??
      schedule?.acq_proposal?.acq_mode_id ??
      proposal?.acq_mode_id ??
      null

    const zeroArea = formatFixedNumber(0, FORM_B_CONFIG.areaDecimals)
    const formattedPoss = formatFixedNumber(possessedAreaNum, FORM_B_CONFIG.areaDecimals)

    const numericModeId = acqModeId != null ? Number(acqModeId) : null
    const isDirectPurchase =
      numericModeId != null && FORM_B_CONFIG.directPurchaseModeIds.includes(numericModeId)
    const isLa = numericModeId != null && FORM_B_CONFIG.laModeIds.includes(numericModeId)
    const isCba = numericModeId != null && FORM_B_CONFIG.cbaModeIds.includes(numericModeId)

    return {
      row: {
        SerialNo: String(serialNo),
        LandLoserName: landLoserName,
        Mouza: mouzaName,
        PlotNo: displayPlotNo,
        TotalArea: formatFixedNumber(totalAreaNum, FORM_B_CONFIG.areaDecimals),
        ApprovedArea: formatFixedNumber(approvedAreaNum, FORM_B_CONFIG.areaDecimals),
        KhatianNo: khatianNo,
        DirectPurchaseArea: isDirectPurchase ? formattedPoss : zeroArea,
        CBAArea: isCba ? formattedPoss : zeroArea,
        LAArea: isLa ? formattedPoss : zeroArea,
        PlotTotalPossessedArea: formattedPoss,
      },
      offeredArea: offeredAreaNum,
      possessedArea: possessedAreaNum,
    }
  }

  private formatDateField(val: unknown, fallback: string): string {
    if (val === null || val === undefined || val === '' || val === 0 || val === BigInt(0)) {
      return fallback
    }
    const ms = parseTimestamp(val)
    if (ms == null || ms <= 0) return fallback
    return formatDOB(ms, fallback)
  }

  private pickNonEmpty(...vals: unknown[]): string | null {
    for (const v of vals) {
      if (v !== undefined && v !== null) {
        const s = String(v).trim()
        if (s.length > 0) return s
      }
    }
    return null
  }
}
