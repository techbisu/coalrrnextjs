import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'

/**
 * FormIIIResolver — Statutory Form-III (Form 3) Employment & Compensation Allotment Proposal / Sanction Register
 *
 * Form-III is the employment allotment proposal and board sanction register prepared following Form-II verification.
 * It incorporates landowner details, land parcel share acreages, Form-II inquiry responses, and Form 3 workspace fields
 * (Proposal Ref No, ECL Board Sanction No, Employment Category, Nominee details, and Compensation Sanction Amount).
 *
 * Template Code: FORM_III
 */
export class FormIIIResolver implements IDocumentResolver {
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
          form_i_claim_plot: true,
        },
      })

      const primaryClaim = (claims[0] || {}) as any
      const allOwnersStr = claims.map((c: any) => c.claimant_name).filter(Boolean).join(', ')
      const ownerName = claims.length > 1 ? allOwnersStr : (primaryClaim.claimant_name || 'N/A')
      const fatherName = primaryClaim.father_husband_name || 'N/A'
      const presentAddr = primaryClaim.present_address || 'N/A'
      const permAddr = primaryClaim.permanent_address || 'N/A'
      const fullAddr = presentAddr === permAddr ? presentAddr : `Present: ${presentAddr} | Permanent: ${permAddr}`
      const epicNo = primaryClaim.epic_no || 'N/A'
      
      const rawAadhaar = primaryClaim.citizen_id_hash || ''
      const aadhaarNo = rawAadhaar && rawAadhaar.length >= 4
        ? `XXXX-XXXX-${rawAadhaar.slice(-4).toUpperCase()}`
        : 'N/A'

      const bankName = primaryClaim.bank_name || 'N/A'
      const bankBranch = primaryClaim.bank_branch || 'N/A'
      const bankAcc = primaryClaim.bank_account_number || 'N/A'
      const ifsc = primaryClaim.bank_ifsc || 'N/A'

      // Fetch Form-II document instance to pull verified Questions 3-13 details
      const form2Instance = await db.document_instance.findFirst({
        where: {
          template_code: 'FORM_II',
          OR: [
            { application_id: applicationId },
            { application_id: { in: rawIds } },
          ],
        },
        orderBy: { entry_ts: 'desc' },
      })

      const form2Fields = (form2Instance?.final_fields_json as any) || {}
      const form2FormData = (form2Instance?.form_data as any) || {}

      // Context contains dynamic form input values for Form 3 saved via DocumentWorkspace
      const ctx = (context && context.form_data) ? context.form_data : (context || {})

      const proposalRefNo = ctx.ProposalRefNo || `PROP/FORM-III/${primaryClaim.claim_code || applicationId}/${new Date().getFullYear()}`
      const boardSanctionNo = ctx.BoardSanctionNo || `ECL/BOARD/SANCTION/${new Date().getFullYear()}`
      const employmentCategory = ctx.EmploymentCategory || 'Group C / Group D Employment'
      const nomineeName = ctx.NomineeName || ownerName
      const nomineeRelation = ctx.NomineeRelation || 'Self (Land Loser)'
      const nomineeDob = ctx.NomineeDob || 'N/A'
      const nomineeQualification = ctx.NomineeQualification || 'N/A'
      const totalCompensationAmount = ctx.TotalCompensationAmount || 'As Per Statutory Schedule'
      const remarks = ctx.Remarks || 'Recommended by Area R&R Committee & Sanctioned by Competent Authority'

      // Inquiry verification responses inherited from Form 2
      const purposeOfPossession = ctx.PurposeOfPossession || form2Fields.PurposeOfPossession || form2FormData.PurposeOfPossession || 'Mining / Coal Extraction'
      const withinApprovedWorkingArea = ctx.WithinApprovedWorkingArea || form2Fields.WithinApprovedWorkingArea || form2FormData.WithinApprovedWorkingArea || 'Yes'
      const competentApprovalStatus = ctx.CompetentApprovalStatus || form2Fields.CompetentApprovalStatus || form2FormData.CompetentApprovalStatus || 'Yes'
      const revenuePlanAttachment = ctx.RevenuePlanAttachment || form2Fields.RevenuePlanAttachment || form2FormData.RevenuePlanAttachment || 'Yes'

      let resolvedUnitName = ctx.NameOfUnit || form2Fields.NameOfUnit || 'N/A'
      let resolvedMineName = ctx.NameOfColliery || form2Fields.NameOfColliery || 'N/A'
      let resolvedAreaName = ctx.AreaName || form2Fields.AreaName || 'N/A'

      // Collect all plot items across all selected claims (1 row per plot, matching Form-II format)
      const allPlotsWithClaimant: any[] = []
      claims.forEach((claimObj: any, claimIdx: number) => {
        const claimPlots = (claimObj as any).form_i_claim_plot || (claimObj as any).plots || []
        const approvedPlots = claimPlots.filter((p: any) => p.title_approval_status === 'APPROVED')
        const targetPlots = approvedPlots.length > 0 ? approvedPlots : claimPlots

        if (targetPlots.length > 0) {
          targetPlots.forEach((p: any) => {
            allPlotsWithClaimant.push({
              ...p,
              claim_idx: claimIdx,
              claimant_name: claimObj.claimant_name,
              father_husband_name: claimObj.father_husband_name,
              claim_code: claimObj.claim_code,
              mouza: claimObj.mouza,
              khatian_no: p.khatian_no || claimObj.khatian_no,
              own_share_acres: p.own_share_acres || p.title_approved_acres || claimObj.own_share_acres,
            })
          })
        } else {
          allPlotsWithClaimant.push({
            claim_idx: claimIdx,
            claimant_name: claimObj.claimant_name,
            father_husband_name: claimObj.father_husband_name,
            claim_code: claimObj.claim_code,
            mouza: claimObj.mouza,
            khatian_no: claimObj.khatian_no,
            own_share_acres: claimObj.own_share_acres,
            plot_no: claimObj.plot_number || claimObj.plot_id,
          })
        }
      })

      const resolvedParcels = await Promise.all(
        allPlotsWithClaimant.map(async (p: any, idx: number) => {
          const rowOwnerName = p.claimant_name || ownerName
          const rowFatherName = p.father_husband_name || fatherName
          const sl = idx + 1

          const plotSchedId = p.plot_schedule_id || p.plot_no || p.plot_id
          const plot = plotSchedId
            ? await db.plot_schedule.findFirst({
                where: {
                  OR: [
                    ...(!isNaN(Number(plotSchedId)) ? [{ schedule_id: BigInt(plotSchedId) }] : []),
                    { plot_no: String(plotSchedId) },
                    { plot_number: String(plotSchedId) },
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
          const rawPlotNo = String(p.plot_no || p.display_plot_no || pl?.plot_no || pl?.plot_number || 'N/A')
          const displayPlotNo = getDisplayPlotNo(rawPlotNo, pl?.state_lgd || p.state_lgd, pl?.mouza_lgd || p.mouza_lgd, pl?.plot_ty || p.plot_ty)

          const mouzaName = pl?.mouza?.mouzaNm || pl?.mouza?.mouza_en || p.mouza || primaryClaim.mouza || 'N/A'
          const khatianNoStr = String(p.khatian_no || pl?.khatian_no || 'N/A')

          const totalRorNum = parseFloat(String(pl?.tot_ror_area ?? p.total_ror_area ?? 0))
          const totalRorArea = totalRorNum > 0 ? totalRorNum.toFixed(4) : 'N/A'

          const approvedAreaNum = parseFloat(String(p.title_approved_acres ?? p.approved_acres ?? p.own_share_acres ?? 0))
          const approvedAreaStr = approvedAreaNum > 0 ? approvedAreaNum.toFixed(4) : '0.0000'

          if (resolvedUnitName === 'N/A' && pl?.acq_proposal?.mine?.mine_en) {
            resolvedUnitName = pl.acq_proposal.mine.mine_en
          }
          if (resolvedMineName === 'N/A' && pl?.acq_proposal?.mine?.mine_en) {
            resolvedMineName = pl.acq_proposal.mine.mine_en
          }
          if (resolvedAreaName === 'N/A' && pl?.acq_proposal?.area?.area_en) {
            resolvedAreaName = pl.acq_proposal.area.area_en
          }

          // Acquisition Mode from acquisition.acq_proposal -> master.acqu_mode (aquisition_method) or inherited from Form 2
          const rawAcqMethod = pl?.acq_proposal?.acqu_mode?.aquisition_method 
            || p.acquisition_mode_offered 
            || form2Fields.AcquisitionMode 
            || form2FormData.AcquisitionMode 
            || primaryClaim.acquisition_mode_offered 
            || 'DIRECT_PURCHASE'
          const upperAcqMethod = String(rawAcqMethod).toUpperCase()
          const isDirectPurchase = upperAcqMethod.includes('DIRECT') || upperAcqMethod.includes('PURCHASE') || upperAcqMethod === 'DP'

          const directPurchaseArea = isDirectPurchase ? approvedAreaStr : 'N/A'
          const cbaArea = !isDirectPurchase ? approvedAreaStr : 'N/A'
          const totalPossessionArea = approvedAreaStr
          const ownershipDate = p.ownership_date ? new Date(p.ownership_date).toLocaleDateString('en-IN') : 'N/A'

          // Purpose of Possession / Land Use Purpose from acquisition.plot_schedule_land_type
          const landTypes = pl?.plot_schedule_land_type || []
          const plotPurposes = landTypes
            .map((lt: any) => lt.use_purpose)
            .filter((up: any) => up && String(up).trim().length > 0)
          const plotPurpose = plotPurposes.length > 0 
            ? [...new Set(plotPurposes)].join(', ') 
            : (p.purpose_of_possession || p.use_purpose || ctx.PurposeOfPossession || form2Fields.PurposeOfPossession || form2FormData.PurposeOfPossession || 'Mining / Coal Extraction')

          const claimSl = (p.claim_idx || 0) + 1
          const loserName = ctx[`LandLoser_${claimSl}_Name`] || rowOwnerName
          const loserCategory = ctx[`LandLoser_${claimSl}_Category`] || employmentCategory
          const loserNominee = ctx[`LandLoser_${claimSl}_NomineeName`] || (claims.length > 1 ? rowOwnerName : nomineeName)
          const loserRelation = ctx[`LandLoser_${claimSl}_NomineeRelation`] || (claims.length > 1 ? 'Self' : nomineeRelation)

          return {
            SlNo: sl,
            SrNo: sl,
            ClaimCode: p.claim_code || primaryClaim.claim_code || applicationId,
            LandOwnerName: loserName,
            LandLoserName: loserName,
            ClaimantName: loserName,
            FatherOrHusbandName: rowFatherName,
            Mouza: mouzaName,
            MouzaName: mouzaName,
            PlotNo: displayPlotNo,
            KhatianNo: khatianNoStr,
            TotalArea: totalRorArea,
            TotalRorArea: totalRorArea,
            OwnShareArea: approvedAreaStr,
            ApprovedArea: approvedAreaStr,
            TotalLand: approvedAreaStr,
            OfferedArea: approvedAreaStr,
            AreaOffered: approvedAreaStr,
            OwnershipDate: ownershipDate,
            DirectPurchase: directPurchaseArea,
            DirectPurchaseArea: directPurchaseArea,
            CBAAct: cbaArea,
            CBAArea: cbaArea,
            PossessionTotalArea: totalPossessionArea,
            TotalPossessionArea: totalPossessionArea,
            PurposeOfPossession: plotPurpose,
            purpose_of_possession: plotPurpose,
            UsePurpose: plotPurpose,
            use_purpose: plotPurpose,
            Purpose: plotPurpose,
            EmploymentCategory: loserCategory,
            NomineeName: loserNominee,
            NomineeRelation: loserRelation,
            CompensationAmount: totalCompensationAmount,
          }
        })
      )

      const fallbackBaseAcres = parseFloat(String(primaryClaim.own_share_acres || 0)).toFixed(4)
      const primaryAcqMode = String(primaryClaim.acquisition_mode_offered || form2Fields.AcquisitionMode || 'DIRECT_PURCHASE').toUpperCase()
      const isPrimaryDirectPurchase = primaryAcqMode.includes('DIRECT') || primaryAcqMode.includes('PURCHASE') || primaryAcqMode === 'DP'

      if (resolvedParcels.length === 0) {
        resolvedParcels.push({
          SlNo: 1,
          SrNo: 1,
          ClaimCode: primaryClaim.claim_code || applicationId,
          LandOwnerName: ownerName,
          LandLoserName: ownerName,
          ClaimantName: ownerName,
          FatherOrHusbandName: fatherName,
          Mouza: primaryClaim.mouza || 'N/A',
          MouzaName: primaryClaim.mouza || 'N/A',
          PlotNo: getDisplayPlotNo(String(primaryClaim.plot_number || primaryClaim.plot_id || 'N/A'), primaryClaim.state_lgd, primaryClaim.mouza_lgd),
          KhatianNo: primaryClaim.khatian_no || 'N/A',
          TotalArea: 'N/A',
          TotalRorArea: 'N/A',
          OwnShareArea: fallbackBaseAcres,
          ApprovedArea: fallbackBaseAcres,
          TotalLand: fallbackBaseAcres,
          OfferedArea: fallbackBaseAcres,
          AreaOffered: fallbackBaseAcres,
          OwnershipDate: 'N/A',
          DirectPurchase: isPrimaryDirectPurchase ? fallbackBaseAcres : 'N/A',
          DirectPurchaseArea: isPrimaryDirectPurchase ? fallbackBaseAcres : 'N/A',
          CBAAct: !isPrimaryDirectPurchase ? fallbackBaseAcres : 'N/A',
          CBAArea: !isPrimaryDirectPurchase ? fallbackBaseAcres : 'N/A',
          PossessionTotalArea: fallbackBaseAcres,
          TotalPossessionArea: fallbackBaseAcres,
          PurposeOfPossession: 'Mining / Coal Extraction',
          purpose_of_possession: 'Mining / Coal Extraction',
          UsePurpose: 'Mining / Coal Extraction',
          use_purpose: 'Mining / Coal Extraction',
          Purpose: 'Mining / Coal Extraction',
          EmploymentCategory: employmentCategory,
          NomineeName: nomineeName,
          NomineeRelation: nomineeRelation,
          CompensationAmount: totalCompensationAmount,
        })
      }

      const allMouzas = Array.from(new Set(resolvedParcels.map((p) => p.Mouza))).join(', ')
      const allPlotNos = Array.from(new Set(resolvedParcels.map((p) => p.PlotNo))).join(', ')
      const allKhatians = Array.from(new Set(resolvedParcels.map((p) => p.KhatianNo))).join(', ')
      const allPurposes = Array.from(new Set(resolvedParcels.map((p) => p.PurposeOfPossession).filter(Boolean))).join(', ') || purposeOfPossession || 'Mining / Coal Extraction'

      const sumTotalArea = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.TotalArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumApprovedArea = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.ApprovedArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumOfferedArea = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.OfferedArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumDirectPurchase = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.DirectPurchaseArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumCBA = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.CBAArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)
      const sumPossessionTotal = resolvedParcels.reduce((acc, p) => {
        const v = parseFloat(p.PossessionTotalArea)
        return acc + (isNaN(v) ? 0 : v)
      }, 0)

      const combinedTotalArea = sumTotalArea > 0 ? sumTotalArea.toFixed(4) : (sumApprovedArea > 0 ? sumApprovedArea.toFixed(4) : fallbackBaseAcres)
      const combinedApprovedArea = sumApprovedArea > 0 ? sumApprovedArea.toFixed(4) : fallbackBaseAcres
      const combinedOfferedArea = sumOfferedArea > 0 ? sumOfferedArea.toFixed(4) : combinedApprovedArea
      const combinedDirectPurchaseArea = sumDirectPurchase > 0 ? sumDirectPurchase.toFixed(4) : (resolvedParcels.some(p => p.DirectPurchaseArea === 'N/A') && sumDirectPurchase === 0 ? 'N/A' : '0.0000')
      const combinedCBAArea = sumCBA > 0 ? sumCBA.toFixed(4) : (resolvedParcels.some(p => p.CBAArea === 'N/A') && sumCBA === 0 ? 'N/A' : '0.0000')
      const combinedTotalPossessionArea = sumPossessionTotal > 0 ? sumPossessionTotal.toFixed(4) : combinedApprovedArea
      const grandTotalLand = combinedTotalPossessionArea

      const tableData = resolvedParcels

      return {
        fields: {
          ClaimCode: primaryClaim.claim_code || applicationId,
          Form3ReportNo: `FORM-III/${primaryClaim.claim_code || applicationId}/${new Date().getFullYear()}`,
          Form2ReportNo: form2Fields.Form2ReportNo || `FORM-II/${primaryClaim.claim_code || applicationId}/${new Date().getFullYear()}`,

          ProposalRefNo: proposalRefNo,
          BoardSanctionNo: boardSanctionNo,
          EmploymentCategory: employmentCategory,
          NomineeName: nomineeName,
          NomineeRelation: nomineeRelation,
          NomineeDob: nomineeDob,
          NomineeQualification: nomineeQualification,
          TotalCompensationAmount: totalCompensationAmount,
          Remarks: remarks,

          // Demographics & Landowner Info
          NameOfUnit: resolvedUnitName,
          UnitName: resolvedUnitName,
          AreaName: resolvedAreaName,

          NameOfColliery: resolvedMineName,
          CollieryName: resolvedMineName,
          MineName: resolvedMineName,

          LandOwnerName: ownerName,
          LandLoserName: ownerName,
          ClaimantName: ownerName,
          FatherOrHusbandName: fatherName,
          PresentAddress: presentAddr,
          PermanentAddress: permAddr,
          FullAddress: fullAddr,
          EpicNumber: epicNo,
          AadhaarNumber: aadhaarNo,

          // Bank Account Info
          BankName: bankName,
          BranchName: bankBranch,
          BankAccountNumber: bankAcc,
          IFSCCode: ifsc,

          // Land Parcel Summary
          Mouza: allMouzas,
          MouzaName: allMouzas,
          PlotNo: allPlotNos,
          TotalArea: combinedTotalArea,
          ApprovedArea: combinedApprovedArea,
          AreaOffered: combinedOfferedArea,
          OfferedArea: combinedOfferedArea,
          KhatianNo: allKhatians,
          CombinedTotalArea: combinedTotalArea,
          CombinedApprovedArea: combinedApprovedArea,
          CombinedAreaOffered: combinedOfferedArea,
          CombinedOfferedArea: combinedOfferedArea,
          CombinedDirectPurchaseArea: combinedDirectPurchaseArea,
          CombinedCBAArea: combinedCBAArea,
          CombinedTotalPossessionArea: combinedTotalPossessionArea,
          GrandTotalLand: grandTotalLand,
          TotalLand: combinedTotalPossessionArea,

          // Form 2 Inherited Verification Statuses
          PurposeOfPossession: allPurposes,
          Purpose: allPurposes,
          LandUse: allPurposes,
          WithinApprovedWorkingArea: withinApprovedWorkingArea,
          CompetentApprovalStatus: competentApprovalStatus,
          RevenuePlanAttachment: revenuePlanAttachment,

          ReportDate: new Date().toLocaleDateString('en-IN'),
        },
        tables: {
          AllotmentTable: tableData,
          LandParcels: tableData,
          ClaimPlots: tableData,
          PlotsTable: tableData,
          LandSchedule: tableData,
          Plots: tableData,
        },
      }
    } catch (err) {
      console.error('Error resolving FormIIIResolver:', err)
      return {
        fields: {
          ClaimCode: applicationId,
          LandOwnerName: 'N/A',
          ReportDate: new Date().toLocaleDateString('en-IN'),
        },
        tables: {
          AllotmentTable: [],
          LandParcels: [],
        },
      }
    }
  }
}