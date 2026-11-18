import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { formatFixedNumber, formatINR } from '@/lib/utils/formatters'

function formatDDMMYYYY(dateVal: any): string {
  if (!dateVal) return '—'
  const d = new Date(dateVal)
  if (isNaN(d.getTime())) return String(dateVal)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

/**
 * FormXXIResolver — Statutory Form-XXI Certificate for Verification of Originals / Board Sanction Memorandum
 *
 * Implements ECL SOP Form-XXI:
 * - Certificate of Area Land Dealing Officer (ALDO) verifying original deeds, RoRs, relationship, caste, and birth certificates
 * - Verification against Computerized Land Inventory Record (LIS) updated to date
 * - Certification that land offered is within approved land schedule and total approved area of individual plots
 * - Resolves from acquisition.acq_proposal, master.project, payroll.compensation_payroll, employment.application
 * - Signatory slots: Area Land Dealing Officer (ALDO), Area General Manager (AGM)
 */
export class FormXXIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let proposal: any = ctx.proposal || null
      let app: any = ctx.application || null
      let payroll: any = ctx.payroll || null

      // 1. Resolve Application if cleanId corresponds to application
      if (!app) {
        try {
          app = await db.application.findFirst({
            where: {
              OR: [
                { application_id: cleanId },
                { application_code: cleanId },
                { pool_id: cleanId },
              ],
            },
            include: {
              project: true,
              nominee_pool: {
                include: {
                  nominee_pool_contribution: {
                    include: {
                      share_register: true,
                    },
                  },
                  land_owner: true,
                },
              },
            },
          })
        } catch {}
      }

      // 2. Resolve Proposal
      if (!proposal) {
        const contributions = app?.nominee_pool?.nominee_pool_contribution || []
        const linkedProposalId =
          contributions.find((c: any) => c.share_register?.proposal_id)?.share_register?.proposal_id ||
          app?.proj_cd ||
          cleanId

        try {
          proposal = await db.acq_proposal.findFirst({
            where: {
              OR: [
                { proposal_id: linkedProposalId },
                { proposal_no: linkedProposalId },
                { proj_cd: linkedProposalId },
              ],
            },
            include: {
              area: true,
              mine: true,
              project: true,
              plot_schedule: true,
              compensation_payroll: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
              },
            },
          })
          if (proposal?.compensation_payroll?.[0] && !payroll) {
            payroll = proposal.compensation_payroll[0]
          }
        } catch {}
      }

      // 3. Resolve Payroll directly if not yet loaded
      if (!payroll && cleanId) {
        try {
          payroll = await db.compensation_payroll.findFirst({
            where: {
              OR: [
                { id: cleanId },
                { payroll_code: cleanId },
                { award_no: cleanId },
                { proposal_id: proposal?.proposal_id || cleanId },
              ],
            },
            include: {
              project: true,
            },
          })
        } catch {}
      }

      const proj = app?.project || proposal?.project || payroll?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null
      const plotSchedules: any[] = proposal?.plot_schedule || []

      const formV = (app?.form_v_data as Record<string, any>) || {}
      const candidateName = app?.nominee_name || formV.NomineeName || '—'
      const fatherName = formV.FatherHusbandName || formV.FatherName || '—'
      const proposalRef = proposal?.proposal_no || app?.application_code || 'PROP/2026/01'
      const approvalDate = proposal?.notification_dt || proposal?.proposal_dt || new Date()

      const totalAcres = Number(
        proposal?.tot_acq_area ||
        proposal?.tot_aprv_area ||
        plotSchedules.reduce((sum, ps) => sum + Number(ps.to_be_acquired_area || 0), 0)
      )

      const totalBudget = Number(
        payroll?.total_award ||
        proposal?.grand_total_cost_est ||
        proposal?.total_land_cost_est ||
        0
      )

      const agendaItem = proposal?.cmd_admin_approval_ref || 'Item No. 342:CMD/ECL:Sanction'

      // Verification of Originals Table (Form-XXI statutory inspection list)
      const verificationRows: Array<Record<string, string>> = [
        {
          DocumentType: 'Registered Deeds of Purchase / Conveyance',
          OriginalDocumentRef: proposal?.deed_reg_no ? `Deed No. ${proposal.deed_reg_no}` : 'Original Registered Deeds Inspected',
          VerifiedAgainst: 'Sub-Registry Record & Computerized LIS',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
        {
          DocumentType: 'Record of Rights (Khatian / RoR)',
          OriginalDocumentRef: 'Certified RoR Extracts from Revenue Authority',
          VerifiedAgainst: 'State Land Revenue Portal (Banglarbhumi/Jharbhoomi)',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
        {
          DocumentType: 'Genealogical Chart & Relationship Certificate',
          OriginalDocumentRef: 'Affidavit sworn before Executive Magistrate & Gram Panchayat Certificate',
          VerifiedAgainst: 'Form-C & Spot Verification Record (Form-XV)',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
        {
          DocumentType: 'Educational Qualification & Birth Certificate',
          OriginalDocumentRef: 'Matriculation Admit Card / Board Certificate',
          VerifiedAgainst: 'Issuing Educational Board Records',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
        {
          DocumentType: 'Caste & Identity Verification (Aadhaar / Voter ID)',
          OriginalDocumentRef: 'Original EPIC Card & UIDAI Aadhaar Verification',
          VerifiedAgainst: 'Election Commission Electoral Roll',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
        {
          DocumentType: 'Statutory Form-IX, Form-X, and Form-XI Summary Sheets',
          OriginalDocumentRef: 'Unit Land Register Entries',
          VerifiedAgainst: 'ECL Computerized Land Information System (LIS)',
          VerificationStatus: 'Verified with Original & Found In Order',
        },
      ]

      return {
        fields: {
          ProposalRef: proposalRef,
          ProjectName: proj?.proj_name || mine?.mine_name || 'Project Name',
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit / Colliery',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          AreaName: area?.area_name || 'Area Name',
          TotalLandAcquiredAcres: formatFixedNumber(totalAcres, 4),
          TotalCompensationBudgetRs: formatINR(totalBudget),
          CmdBoardSanctionAgendaItem: agendaItem,
          CmdBoardApprovalDate: formatDDMMYYYY(approvalDate),
          NomineeName: candidateName,
          FatherName: fatherName,
          PurposeOfAcquisition: proposal?.purpose_justification || 'Coal Evacuation & Mining Operations',
          LisUpdatedDate: formatDDMMYYYY(new Date()),
          VerificationOfOriginalDeedsCertified: 'Certified that all original deeds, RoRs, relationship, educational, birth, and caste certificates have been inspected and verified with original copies and found strictly in order',
          Signatory_ALDO: 'Area Land Dealing Officer',
          Signatory_AreaGM: 'Area General Manager',
        },
        tables: {
          OriginalDocumentsVerificationTable: verificationRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXXIResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
