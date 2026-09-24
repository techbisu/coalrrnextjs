import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import fs from 'fs'
import path from 'path'

/**
 * FormIResolver — Citizen Land/Employment Intake (Form-I)
 *
 * Form-I captures the landowner's personal declaration, bank details,
 * land plot ownerships, and consent for compensation.
 *
 * Template: D:\COALRR\coalrrnextjs\src\lib\engines\docx\templates\Form-I-Template.docx
 */
export class FormIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const claim = await db.form_i_claim.findFirst({
        where: {
          OR: [
            { id: applicationId },
            { claim_code: applicationId },
          ],
        },
        include: {
          land_loser: true,
          form_i_claim_plot: true,
        },
      })

      if (!claim) {
        return {
          fields: {
            ClaimCode: applicationId,
            LandOwnerName: 'N/A',
            ApplicationDate: new Date().toLocaleDateString('en-IN'),
          },
          tables: {
            LandParcels: [],
          },
        }
      }

      // Land Loser profile via land_loser relation or direct lookup by citizen_id_hash
      const masterProfile = (claim as any).land_loser || (claim.citizen_id_hash
        ? await db.land_loser_master.findUnique({
            where: { citizen_id_hash: claim.citizen_id_hash },
          })
        : null)
      const c = claim as any

      const ownerName = masterProfile?.full_name || c.claimant_name || 'N/A'
      const fatherName = masterProfile?.father_husband_name || c.father_husband_name || 'N/A'
      const presentAddr = masterProfile?.present_address || c.present_address || 'N/A'
      const permAddr = masterProfile?.permanent_address || c.permanent_address || presentAddr || 'N/A'
      const fullAddr = presentAddr === permAddr ? presentAddr : `Present: ${presentAddr} | Permanent: ${permAddr}`
      
      const epicNo = IdentityCryptoService.decrypt(masterProfile?.epic_no_enc) || IdentityCryptoService.decrypt(c.epic_no_enc) || (masterProfile as any)?.epic_no || c.epic_no || 'N/A'
      const panNo = IdentityCryptoService.decrypt(masterProfile?.pan_number_enc) || (masterProfile as any)?.pan_number || c.pan_number || c.pan_hash || 'N/A'

      const occupation = masterProfile?.occupation || c.occupation || 'N/A'
      const gender = c.gender || masterProfile?.gender || 'N/A'
      const nationality = c.nationality || masterProfile?.nationality || 'Indian'
      const religion = c.religion || masterProfile?.religion || 'N/A'
      const caste = c.caste_category || masterProfile?.caste_category || 'N/A'

      const bankName = masterProfile?.bank_name || c.bank_name || 'N/A'
      const bankBranch = masterProfile?.bank_branch || c.bank_branch || 'N/A'
      const bankAcc = masterProfile?.bank_account_number || c.bank_account_number || 'N/A'
      const ifsc = masterProfile?.bank_ifsc || c.bank_ifsc || 'N/A'
      const photoDocId = c.photo_doc_id || masterProfile?.photo_doc_id || ''

      let photoPath = ''
      if (photoDocId) {
        const fileRec = await db.file_record.findFirst({
          where: { OR: [{ file_id: photoDocId }, { original_name: photoDocId }] },
          include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
        })
        if (fileRec?.file_version[0]?.storage_path) {
          const fullPath = path.join(process.cwd(), 'uploads', fileRec.file_version[0].storage_path)
          if (fs.existsSync(fullPath)) {
            photoPath = fullPath
          }
        }
      }

      const decls: any[] = Array.isArray(c.statutory_declarations) ? (c.statutory_declarations as any[]) : []
      const getDecl = (qNo: number) => decls.find((d: any) => d.q_no === qNo)

      // Q9 to Q15 Declarations
      const q9Answer = (c.prior_compensation_received !== null && c.prior_compensation_received !== undefined)
        ? (c.prior_compensation_received ? 'YES' : 'NO')
        : (getDecl(9)?.answer_boolean ? 'YES' : 'NO')
      const q9Details = c.prior_compensation_details || getDecl(9)?.details || 'N/A'

      const q11Answer = (c.prior_employment_linked !== null && c.prior_employment_linked !== undefined)
        ? (c.prior_employment_linked ? 'YES' : 'NO')
        : (getDecl(11)?.answer_boolean ? 'YES' : 'NO')
      const q11Details = c.prior_employment_details || getDecl(11)?.details || 'N/A'

      const q12Answer = (c.is_free_from_disputes !== null && c.is_free_from_disputes !== undefined)
        ? (c.is_free_from_disputes ? 'YES' : 'NO')
        : (getDecl(12)?.answer_boolean !== false ? 'YES' : 'NO')
      const q12Details = c.dispute_details || getDecl(12)?.details || 'N/A'

      const q13Answer = (c.is_free_from_encumbrances !== null && c.is_free_from_encumbrances !== undefined)
        ? (c.is_free_from_encumbrances ? 'YES' : 'NO')
        : (getDecl(13)?.answer_boolean !== false ? 'YES' : 'NO')
      const q13Details = c.encumbrance_details || getDecl(13)?.details || 'N/A'

      const q14Answer = (c.can_handover_possession !== null && c.can_handover_possession !== undefined)
        ? (c.can_handover_possession ? 'YES' : 'NO')
        : (getDecl(14)?.answer_boolean !== false ? 'YES' : 'NO')
      const q14Details = c.possession_reason || getDecl(14)?.details || 'N/A'

      const q15Answer = (c.opted_monetary_in_lieu_of_employment !== null && c.opted_monetary_in_lieu_of_employment !== undefined)
        ? (c.opted_monetary_in_lieu_of_employment ? 'YES' : 'NO')
        : (getDecl(15)?.answer_boolean ? 'YES' : 'NO')
      const q15Details = c.monetary_opt_reason || getDecl(15)?.details || 'N/A'

      const plotsList = claim.form_i_claim_plot || []

      const resolvedParcels = await Promise.all(
        plotsList.map(async (p: any) => {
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
                      acqu_mode: true,
                    },
                  },
                },
              })
            : null

          const pl = plot as any
          let mouzaName = pl?.mouza?.mouza_en || ''
          if (!mouzaName && pl?.mouza_lgd) {
            const m = await db.mouza.findFirst({ where: { mouza_lgd: pl.mouza_lgd } })
            if (m) mouzaName = m.mouza_en
          }
          if (!mouzaName && pl?.jl_no) {
            mouzaName = `JL-${pl.jl_no}`
          }
          if (!mouzaName) mouzaName = 'N/A'

          const rawPlotNo = p.plot_no || pl?.plot_no || pl?.plot_number || 'N/A'
          const displayPlotNo = getDisplayPlotNo(rawPlotNo, pl?.mouza?.state_lgd, pl?.mouza?.mouza_lgd)
          const ownShareArea = p.own_share_acres ? String(p.own_share_acres) : (pl?.own_share_acres ? String(pl.own_share_acres) : '0.0000')
          const totalArea = p.total_ror_area ? String(p.total_ror_area) : (pl?.to_be_acquired_area ? String(pl.to_be_acquired_area) : ownShareArea)
          const rawAcqMethod = pl?.acq_proposal?.acqu_mode?.aquisition_method || 'Direct Purchase'
          const isDirect = String(rawAcqMethod).toUpperCase().includes('DIRECT')
          const isCBA = !isDirect

          return {
            MouzaName: mouzaName,
            PlotNo: displayPlotNo,
            TotalArea: totalArea,
            KhatianNo: p.khatian_no || 'N/A',
            OwnShareArea: ownShareArea,
            LegalInstrument: p.link_deed_no ? `Deed ${p.link_deed_no}` : 'N/A',
            OwnershipDate: p.ownership_date ? new Date(p.ownership_date).toLocaleDateString('en-IN') : 'N/A',
            PreviousOwnerName: p.transferor_name || ownerName || 'N/A',
            PreviousOwnerFatherName: p.transferor_father_name || p.transferor_father_husband_name || fatherName || 'N/A',
            PreviouslyTransferredArea: '0.0000',
            SaleDeedArea: isDirect ? ownShareArea : 'NA',
            CBAArea: isCBA ? ownShareArea : 'NA',
            OfferedArea: ownShareArea,
            DirectPurchaseNoticeNo: isDirect ? 'Direct Purchase' : 'NA',
            CBANoticeNo: isCBA ? 'ECL/LA/NOTICE' : 'NA',
          }
        })
      )

      const primaryParcel = resolvedParcels.length > 0
        ? resolvedParcels[0]
        : {
            MouzaName: 'N/A',
            PlotNo: 'N/A',
            TotalArea: '0.0000',
            KhatianNo: 'N/A',
            OwnShareArea: '0.0000',
            LegalInstrument: 'N/A',
            OwnershipDate: 'N/A',
            PreviousOwnerName: 'N/A',
            PreviousOwnerFatherName: 'N/A',
            PreviouslyTransferredArea: '0.0000',
            SaleDeedArea: '0.0000',
            CBAArea: '0.0000',
            OfferedArea: '0.0000',
            DirectPurchaseNoticeNo: 'N/A',
            CBANoticeNo: 'N/A',
          }

      return {
        fields: {
          ClaimCode: claim.claim_code,

          // Land Owner Name (Q1)
          LandOwnerName: ownerName,

          // Father / Husband Name (Q2)
          FatherOrHusbandName: fatherName,

          // Address (Q3)
          PresentAddress: presentAddr,
          PermanentAddress: permAddr,
          FullAddress: fullAddr,

          // Voter (EPIC) & PAN Number (Q4, Q4 a)
          EpicNumber: epicNo,
          PanNumber: panNo,

          // Demographics (Q5 - Q8)
          Occupation: occupation,
          Gender: gender,
          Nationality: nationality,
          Religion: religion,
          CommunityCategory: caste,

          // Top-level Table Placeholders in Form-I-Template.docx
          MouzaName: primaryParcel.MouzaName,
          PlotNo: primaryParcel.PlotNo,
          TotalArea: primaryParcel.TotalArea,
          KhatianNo: primaryParcel.KhatianNo,
          OwnShareArea: primaryParcel.OwnShareArea,
          LegalInstrument: primaryParcel.LegalInstrument,
          OwnershipDate: primaryParcel.OwnershipDate,
          PreviousOwnerName: primaryParcel.PreviousOwnerName,
          PreviousOwnerFatherName: primaryParcel.PreviousOwnerFatherName,
          PreviouslyTransferredArea: primaryParcel.PreviouslyTransferredArea,
          SaleDeedArea: primaryParcel.SaleDeedArea,
          CBAArea: primaryParcel.CBAArea,
          OfferedArea: primaryParcel.OfferedArea,
          DirectPurchaseNoticeNo: primaryParcel.DirectPurchaseNoticeNo,
          CBANoticeNo: primaryParcel.CBANoticeNo,

          // Question 9: Prior Compensation
          CompensationReceived: q9Answer,
          CompensationDetails: q9Details,

          // Question 10: Bank Details
          BankName: bankName,
          BranchName: bankBranch,
          BankAccountNumber: bankAcc,
          IFSCCode: ifsc,

          // Question 11: Prior Employment Linked
          PreviousEmploymentClaim: q11Answer,
          EmploymentClaimDetails: q11Details,

          // Question 12: Disputes Free
          LandDisputeStatus: q12Answer,
          DisputeDetails: q12Details,

          // Question 13: Encumbrances Free
          EncumbranceFree: q13Answer,
          EncumbranceDetails: q13Details,

          // Question 14: Handover Possession
          PeacefulPossession: q14Answer,
          PossessionRemarks: q14Details,

          // Question 15: One Time Monetary Compensation
          OneTimeCompensationAccepted: q15Answer,
          CompensationRemarks: q15Details,

          ApplicationDate: claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
          ApplicantPhoto: photoPath || (photoDocId ? `/api/files/${photoDocId}/download` : ''),
          ApplicantSignature: ownerName,
        },
        tables: {
          LandParcels: resolvedParcels.length > 0 ? resolvedParcels : [primaryParcel],
        },
      }
    } catch (err) {
      console.error('Error resolving FormIResolver:', err)
      return {
        fields: {
          ClaimCode: applicationId,
          LandOwnerName: 'N/A',
          ApplicationDate: new Date().toLocaleDateString('en-IN'),
        },
        tables: {
          LandParcels: [],
        },
      }
    }
  }
}
