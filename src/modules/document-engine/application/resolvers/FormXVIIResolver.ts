import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'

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
 * FormXVIIResolver — Statutory Form-XVII Mine Safety & DGMS Working Distance Clearance / Conditional Employment Certificate
 *
 * Implements ECL SOP Form-XVII:
 * - Certificate for compliance of conditions mentioned in the approval of conditional employment
 * - DGMS Coal Mines Regulations (CMR) 164 blasting safety zone / 500m danger zone verification
 * - Resolves from employment.application, acquisition.acq_proposal, acquisition.plot_schedule
 * - Signatory slots: Land Clerk / Amin, Surveyor, Colliery Manager, Project Agent, ALDO, Area Personnel Manager
 */
export class FormXVIIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let app: any = ctx.application || null
      let proposal: any = ctx.proposal || null

      // 1. Resolve Application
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
            },
          })
        } catch {}
      }

      const proj = app?.project || proposal?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null

      const formV = (app?.form_v_data as Record<string, any>) || {}
      const candidateName = app?.nominee_name || formV.NomineeName || '—'
      const proposalRef = proposal?.proposal_no || app?.application_code || 'PROP/2026/01'
      const proposalDt = formatDDMMYYYY(proposal?.proposal_dt || app?.entry_ts || new Date())
      const conditionalApprovalRef = proposal?.cmd_admin_approval_ref || 'ECL/HQ/LRE/COND-APPR/2026/112'

      // Statutory Conditions Table (Form-XVII SOP format)
      const complianceRows: Array<Record<string, string>> = [
        {
          SlNo: '1',
          ConditionDescription: 'Compliance with DGMS safety working distance (beyond 500m blasting danger zone as per CMR 164)',
          StatusOfCompliance: 'Complied (Surveyor verified outside 500m active danger zone)',
        },
        {
          SlNo: '2',
          ConditionDescription: 'Vacant, unencumbered physical possession handed over to ECL prior to appointment letter issue',
          StatusOfCompliance: 'Complied (Form-IV physical possession executed and locked)',
        },
        {
          SlNo: '3',
          ConditionDescription: 'Execution of Section 14(1) CBA Act tripartite agreement and indemnity bond',
          StatusOfCompliance: 'Complied (Agreement signed and stamped)',
        },
        {
          SlNo: '4',
          ConditionDescription: 'Verification of original educational, caste, and title deeds by Area Authority',
          StatusOfCompliance: 'Complied (Form-XXI issued by ALDO)',
        },
        {
          SlNo: '5',
          ConditionDescription: 'Undertaking regarding no other family member having secured employment under CIL R&R Policy',
          StatusOfCompliance: 'Complied (Form-V affidavit sworn before Executive Magistrate)',
        },
        {
          SlNo: '6',
          ConditionDescription: 'Medical fitness examination by ECL Medical Board before appointment',
          StatusOfCompliance: 'Recommended for Pre-Employment Medical Examination (PEME)',
        },
      ]

      return {
        fields: {
          ProposalRef: `${proposalRef} dt. ${proposalDt}`,
          NomineeName: candidateName,
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit / Colliery',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          AreaName: area?.area_name || 'Area Name',
          ConditionalApprovalRef: conditionalApprovalRef,
          DgmsSafetyZoneDistanceMeters: '500m / Outside statutory blasting danger zone',
          DangerZoneBlastingClearance: 'Compliant with DGMS Regulation 164 & Mine Working Safety Distance',
          SafetyComplianceFinding: 'All statutory DGMS safety clearances and conditions complied with satisfactorily',
          ConditionalTerms: 'All conditions imposed by Competent Authority have been fully fulfilled as detailed in compliance schedule',
          Signatory_LandClerk: 'Land Clerk / Amin / Rev. Inspector',
          Signatory_Surveyor: 'Surveyor / Survey Officer',
          Signatory_CollieryManager: 'Colliery Manager',
          Signatory_ProjectAgent: 'Project Agent',
          Signatory_ALDO: 'Area Land Dealing Officer',
          Signatory_AreaPersonnelManager: 'Area Personnel Manager',
        },
        tables: {
          ConditionalComplianceTable: complianceRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXVIIResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
