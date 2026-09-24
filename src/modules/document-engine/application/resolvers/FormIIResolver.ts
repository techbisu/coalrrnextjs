import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

/**
 * FormIIResolver — Statutory Form-II (Form 2) Claim Verification & Award Report
 *
 * Form-II is the verification and award recommendation report prepared by the Revenue/LA Officer,
 * incorporating landowner declarations, land parcel details, and Questions 3 to 13 verification fields.
 *
 * Template Code: FORM_II
 */
export class FormIIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      // Support single OR comma-separated batch claim IDs
      const rawIds = String(applicationId).split(',').map((s) => s.trim()).filter(Boolean)
      
      const claims = await db.form_i_claim.findMany({
        where: {
          OR: [
            { id: { in: rawIds } },
            { claim_code: { in: rawIds } },
          ],
        },
        include: {
          land_loser: true,
          form_i_claim_plot: true,
        },
      })

      const hashes = claims.map((c: any) => c.citizen_id_hash).filter(Boolean)
      const losers = hashes.length > 0 
        ? await db.land_loser_master.findMany({ where: { citizen_id_hash: { in: hashes as string[] } } })
        : []
      const loserMap = new Map(losers.map((l: any) => [l.citizen_id_hash, l]))

      const primaryClaim = (claims[0] || {}) as any
      const primaryLoser: any = loserMap.get(primaryClaim.citizen_id_hash) || primaryClaim.land_loser || null
      const allOwnersStr = claims.map((c: any) => loserMap.get(c.citizen_id_hash)?.full_name || c.land_loser?.full_name || c.claimant_name).filter(Boolean).join(', ')
      const ownerName = claims.length > 1 ? allOwnersStr : (primaryLoser?.full_name || primaryClaim.claimant_name || 'N/A')
      const fatherName = primaryLoser?.father_husband_name || primaryClaim.father_husband_name || 'N/A'
      const presentAddr = primaryLoser?.present_address || primaryClaim.present_address || 'N/A'
      const permAddr = primaryLoser?.permanent_address || primaryClaim.permanent_address || presentAddr || 'N/A'
      const fullAddr = presentAddr === permAddr ? presentAddr : `Present: ${presentAddr} | Permanent: ${permAddr}`
      const epicNo = IdentityCryptoService.decrypt(primaryLoser?.epic_no_enc) || IdentityCryptoService.decrypt(primaryClaim.epic_no_enc) || (primaryLoser as any)?.epic_no || primaryClaim.epic_no || 'N/A'
      
      const rawAadhaar = primaryClaim.citizen_id_hash || primaryLoser?.pan_hash || ''
      const aadhaarNo = rawAadhaar && rawAadhaar.length >= 4
        ? `XXXX-XXXX-${rawAadhaar.slice(-4).toUpperCase()}`
        : 'N/A'

      const bankName = primaryLoser?.bank_name || primaryClaim.bank_name || 'N/A'
      const bankBranch = primaryLoser?.bank_branch || primaryClaim.bank_branch || 'N/A'
      const bankAcc = primaryLoser?.bank_account_number || primaryClaim.bank_account_number || 'N/A'
      const ifsc = primaryLoser?.bank_ifsc || primaryClaim.bank_ifsc || 'N/A'

      // Context contains dynamic form input values for Questions 3 to 13 saved via DocumentWorkspace
      const ctx = (context && context.form_data) ? context.form_data : (context || {})

      const purposeOfPossession = ctx.PurposeOfPossession || ctx.Q3_PurposeOfPossession || ''
      const ownershipBeforeUse = ctx.OwnershipBeforeUse || ctx.Q4_OwnershipPriorToCompanyUse || ''
      const withinApprovedWorkingArea = ctx.WithinApprovedWorkingArea || ctx.Q5_LiesInApprovedProjectArea || ''
      
      const compVal = ctx.CompetentApprovalStatus || ctx.Q6_IncludedInApprovedSchedule || ''
      const refNo = ctx.CompetentApprovalRefNo ? String(ctx.CompetentApprovalRefNo).trim() : ''
      const rawDoc = ctx.CompetentApprovalDocId
      const fileName = typeof rawDoc === 'object' && rawDoc?.file_name ? String(rawDoc.file_name) : ''

      const compRefParts: string[] = []
      if (refNo) compRefParts.push(`Ref No: ${refNo}`)
      if (fileName) compRefParts.push(`Attached Copy: ${fileName}`)

      const competentApprovalStatus = compVal === 'Yes' 
        ? (compRefParts.length > 0 ? `Yes (${compRefParts.join(' | ')})` : 'Yes') 
        : (compVal === 'No' ? 'No' : '')

      const previouslyAcquiredStatus = ctx.PreviouslyAcquiredStatus || ctx.Q7_NeverAcquiredOrBelongsToECL || ''
      const erstwhileManagementStatus = ctx.ErstwhileManagementStatus || ctx.Q8_AcquiredBeforeNationalization || ''
      const preNationalizationDamageStatus = ctx.PreNationalizationDamageStatus || ctx.Q9_AffectedDamagedBeforeNationalization || ''
      const governmentLandStatus = ctx.GovernmentLandStatus || ctx.Q10_VestedInStateOrForestDept || ''
      const previousCompensationStatus = ctx.PreviousCompensationStatus || ctx.Q11_PriorCompensationOrBenefitProvided || ''
      const masterPlanStatus = ctx.MasterPlanStatus || ctx.Q12_IncludedInRaniganjMasterPlan || ''
      
      const revVal = ctx.RevenuePlanAttachment || ctx.Q13_RevenuePlanAttached || ''
      const rawRevDoc = ctx.RevenuePlanDocId
      const revFileName = typeof rawRevDoc === 'object' && rawRevDoc?.file_name ? String(rawRevDoc.file_name) : ''

      const revenuePlanAttachment = revVal === 'Yes'
        ? (revFileName ? `Yes (Attached Map: ${revFileName})` : 'Yes')
        : (revVal === 'No' ? 'No' : '')

      let resolvedUnitName = ctx.NameOfUnit || 'N/A'
      let resolvedMineName = ctx.NameOfColliery || 'N/A'
      let resolvedAreaName = ctx.AreaName || 'N/A'

      // Collect all plot items across all selected claims
      const allPlotsWithClaimant: any[] = []
      for (const claimObj of claims) {
        const claimPlots = (claimObj as any).form_i_claim_plot || []
        const approvedPlots = claimPlots.filter((p: any) => p.title_approval_status === 'APPROVED')
        const targetPlots = approvedPlots.length > 0 ? approvedPlots : claimPlots
        for (const p of targetPlots) {
          allPlotsWithClaimant.push({
            ...p,
            claimant_name: (claimObj as any).claimant_name,
            father_husband_name: (claimObj as any).father_husband_name,
            present_address: (claimObj as any).present_address,
          })
        }
      }

      const resolvedParcels = await Promise.all(
        allPlotsWithClaimant.map(async (p: any, idx: number) => {
          const rowOwnerName = p.claimant_name || ownerName
          const rowFatherName = p.father_husband_name || fatherName
          const rowPresentAddr = p.present_address || presentAddr
          const rowFullAddr = rowPresentAddr === permAddr ? rowPresentAddr : `Present: ${rowPresentAddr} | Permanent: ${permAddr}`

          const plotSchedId = p.plot_schedule_id || p.plot_no
          const plot = plotSchedId
            ? await db.plot_schedule.findFirst({
                where: {
                  OR: [
                    ...(!isNaN(Number(plotSchedId)) ? [{ schedule_id: BigInt(plotSchedId) }] : []),
                    { plot_no: plotSchedId },
                    { plot_number: plotSchedId },
                  ],
                },
                include: {
                  mouza: true,
                  acq_proposal: {
                    include: {
                      area: true,
                      mine: true,
                      project: true,
                      acqu_mode: true,
                    },
                  },
                  plot_schedule_land_type: true,
                },
              })
            : null

          const pl = plot as any
          let resolvedProjectName = pl?.acq_proposal?.project?.projNm || 'N/A'

          if (resolvedProjectName === 'N/A' && pl?.acq_proposal?.proj_cd) {
            const projDb = await db.project.findFirst({
              where: { projCd: String(pl.acq_proposal.proj_cd) },
            })
            if (projDb?.projNm) {
              resolvedProjectName = projDb.projNm
            }
          }

          if (pl?.acq_proposal?.area?.area_en) {
            resolvedAreaName = pl.acq_proposal.area.area_en
          }
          if (pl?.acq_proposal?.mine?.mine_en) {
            resolvedMineName = pl.acq_proposal.mine.mine_en
          }

          let unitProjectStr = ''
          if (resolvedMineName !== 'N/A' && resolvedProjectName !== 'N/A') {
            unitProjectStr = `${resolvedMineName} / ${resolvedProjectName}`
          } else if (resolvedMineName !== 'N/A') {
            unitProjectStr = resolvedMineName
          } else if (resolvedProjectName !== 'N/A') {
            unitProjectStr = resolvedProjectName
          }

          if (unitProjectStr && resolvedAreaName !== 'N/A') {
            resolvedUnitName = `${unitProjectStr} & ${resolvedAreaName}`
          } else if (unitProjectStr) {
            resolvedUnitName = unitProjectStr
          } else if (resolvedAreaName !== 'N/A') {
            resolvedUnitName = resolvedAreaName
          } else {
            resolvedUnitName = 'N/A'
          }

          const mouzaName = pl?.mouza?.mouza_en || (pl?.jl_no ? `JL-${pl.jl_no}` : 'N/A')
          const jlNo = pl?.jl_no || 'N/A'
          const rawPlotNo = p.plot_no || pl?.plot_no || pl?.plot_number || 'N/A'
          const displayPlotNo = getDisplayPlotNo(rawPlotNo, pl?.mouza?.state_lgd, pl?.mouza?.mouza_lgd)
          
          // Form 1 Approved Area for Claimant Plot
          const ownShareArea = p.own_share_acres ? String(p.own_share_acres) : '0.0000'
          
          // Total Area from acquisition.plot_schedule to_be_acquired_area
          const plotSchedToBeAcquired = pl?.to_be_acquired_area != null ? String(pl.to_be_acquired_area) : null
          const totalArea = plotSchedToBeAcquired || (p.total_ror_area ? String(p.total_ror_area) : ownShareArea)
          
          // Acquisition Mode from acquisition.acq_proposal -> master.acqu_mode (aquisition_method)
          const rawAcqMethod = pl?.acq_proposal?.acqu_mode?.aquisition_method || 'DIRECT_PURCHASE'
          const upperAcqMethod = String(rawAcqMethod).toUpperCase()
          const isDirectPurchase = upperAcqMethod.includes('DIRECT') || upperAcqMethod.includes('PURCHASE')
          
          const directPurchaseArea = isDirectPurchase ? ownShareArea : 'N/A'
          const cbaArea = !isDirectPurchase ? ownShareArea : 'N/A'

          const sharePct = p.total_ror_area && Number(p.total_ror_area) > 0 
            ? `${((Number(p.own_share_acres) / Number(p.total_ror_area)) * 100).toFixed(2)}%`
            : '100%'

          // Purpose of Possession / Land Use Purpose from acquisition.plot_schedule_land_type
          const landTypes = pl?.plot_schedule_land_type || []
          const plotPurposes = landTypes
            .map((lt: any) => lt.use_purpose)
            .filter((up: any) => up && String(up).trim().length > 0)
          const plotPurpose = plotPurposes.length > 0 
            ? [...new Set(plotPurposes)].join(', ') 
            : (p.purpose_of_possession || p.use_purpose || ctx.PurposeOfPossession || ctx.Q3_PurposeOfPossession || 'Mining / Coal Extraction')

          return {
            LandLoserName: rowOwnerName,
            Mouza: mouzaName,
            PlotNo: displayPlotNo,
            TotalArea: totalArea,
            ApprovedArea: ownShareArea,
            AreaOffered: ownShareArea,
            KhatianNo: p.khatian_no || 'N/A',
            OwnershipDate: p.ownership_date ? new Date(p.ownership_date).toLocaleDateString('en-IN') : 'N/A',
            DirectPurchaseArea: directPurchaseArea,
            CBAArea: cbaArea,
            TotalPossessionArea: ownShareArea,
            PurposeOfPossession: plotPurpose,
            DateOfUse: p.ownership_date ? new Date(p.ownership_date).toLocaleDateString('en-IN') : 'N/A',
          }
        })
      )

      const primaryParcel = resolvedParcels.length > 0
        ? resolvedParcels[0]
        : {
            LandLoserName: ownerName,
            Mouza: 'N/A',
            PlotNo: 'N/A',
            TotalArea: '0.0000',
            ApprovedArea: '0.0000',
            AreaOffered: '0.0000',
            KhatianNo: 'N/A',
            OwnershipDate: 'N/A',
            DirectPurchaseArea: '0.0000',
            CBAArea: '0.0000',
            TotalPossessionArea: '0.0000',
            PurposeOfPossession: 'Mining / Coal Extraction',
            DateOfUse: 'N/A',
          }

      const tableData = resolvedParcels.length > 0 ? resolvedParcels : [primaryParcel]

      const sumTotalArea = resolvedParcels.reduce((acc, p) => acc + (Number(p.TotalArea) || 0), 0)
      const sumApprovedArea = resolvedParcels.reduce((acc, p) => acc + (Number(p.ApprovedArea) || 0), 0)

      const sumDirectPurchase = resolvedParcels.reduce((acc, p) => {
        const v = Number(p.DirectPurchaseArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumCBA = resolvedParcels.reduce((acc, p) => {
        const v = Number(p.CBAArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)

      const combinedTotalArea = sumTotalArea > 0 ? sumTotalArea.toFixed(4) : primaryParcel.TotalArea
      const combinedApprovedArea = sumApprovedArea > 0 ? sumApprovedArea.toFixed(4) : primaryParcel.ApprovedArea
      const combinedDirectPurchaseArea = sumDirectPurchase > 0 ? sumDirectPurchase.toFixed(4) : (resolvedParcels.some(p => p.DirectPurchaseArea === 'N/A') && sumDirectPurchase === 0 ? 'N/A' : '0.0000')
      const combinedCBAArea = sumCBA > 0 ? sumCBA.toFixed(4) : (resolvedParcels.some(p => p.CBAArea === 'N/A') && sumCBA === 0 ? 'N/A' : '0.0000')

      const combinedPurposeOfPossession = ctx.PurposeOfPossession || ctx.Q3_PurposeOfPossession || (
        resolvedParcels.map((p: any) => p.PurposeOfPossession).filter((v: any) => v && v !== 'N/A').length > 0
          ? [...new Set(resolvedParcels.map((p: any) => p.PurposeOfPossession).filter((v: any) => v && v !== 'N/A'))].join(', ')
          : (purposeOfPossession || 'Mining / Coal Extraction')
      )

      return {
        fields: {
          UnitName: resolvedUnitName,

          CombinedTotalArea: combinedTotalArea,
          CombinedApprovedArea: combinedApprovedArea,
          CombinedAreaOffered: combinedApprovedArea,
          CombinedDirectPurchaseArea: combinedDirectPurchaseArea,
          CombinedCBAArea: combinedCBAArea,
          CombinedTotalPossessionArea: combinedApprovedArea,

          PurposeOfPossession: combinedPurposeOfPossession,
          Q3_PurposeOfPossession: combinedPurposeOfPossession,
          OwnershipBeforeUse: ownershipBeforeUse,
          WithinApprovedWorkingArea: withinApprovedWorkingArea,
          CompetentApprovalStatus: competentApprovalStatus,
          PreviouslyAcquiredStatus: previouslyAcquiredStatus,
          ErstwhileManagementStatus: erstwhileManagementStatus,
          PreNationalizationDamageStatus: preNationalizationDamageStatus,
          GovernmentLandStatus: governmentLandStatus,
          PreviousCompensationStatus: previousCompensationStatus,
          MasterPlanStatus: masterPlanStatus,
          RevenuePlanAttachment: revenuePlanAttachment,

          LandClerkSignature: ctx.LandClerkSignature || '[ Land Clerk / Amin / Rev.Inspector ]',
          SurveyOfficerSignature: ctx.SurveyOfficerSignature || '[ Surveyor / Survey Officer ]',
          ManagerSignature: ctx.ManagerSignature || '[ Colliery / Project Manager ]',
          ProjectOfficerSignature: ctx.ProjectOfficerSignature || '[ Project Officer / Agent ]',
        },
        tables: {
          LandParcels: tableData,
        },
      }
    } catch (err) {
      console.error('Error resolving FormIIResolver:', err)
      return {
        fields: {
          UnitName: 'N/A',
        },
        tables: {
          LandParcels: [],
        },
      }
    }
  }
}