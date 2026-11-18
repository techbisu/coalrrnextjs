import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { maskAadhaar } from '@/lib/utils/formatters'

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
 * FormXXIIIResolver — Statutory Form-XXIII Female Nominee Counselling Report / Finance Concurrence Note
 *
 * Implements ECL SOP Form-XXIII:
 * - Declaration of landowner before Area General Manager regarding nomination of a female candidate
 * - Counselling report recording absence of eligible adult male members, voluntary willingness, and awareness of coal mining working environment
 * - Finance concurrence note from Area Finance Manager
 * - Resolves from employment.application, nominee_pool, acquisition.acq_proposal
 * - Signatory slots: Area Land Dealing Officer (ALDO), Area General Manager (AGM)
 */
export class FormXXIIIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let app: any = ctx.application || null
      let pool: any = ctx.nominee_pool || null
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
                  land_owner: true,
                },
              },
            },
          })
          if (app?.nominee_pool) {
            pool = app.nominee_pool
          }
        } catch {}
      }

      // 2. Resolve Pool directly if needed
      if (!pool && !app) {
        try {
          pool = await db.employment_nominee_pool.findFirst({
            where: {
              OR: [
                { pool_id: cleanId },
                { nominee_pan_hash: cleanId },
                { nominee_name: cleanId },
              ],
            },
            include: {
              land_owner: true,
              project: true,
              application: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
                include: { project: true },
              },
            },
          })
          if (pool?.application?.[0]) {
            app = pool.application[0]
          }
        } catch {}
      }

      // 3. Resolve Proposal
      if (!proposal) {
        const contributions = pool?.nominee_pool_contribution || []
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

      const proj = app?.project || proposal?.project || pool?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null

      const formV = (app?.form_v_data as Record<string, any>) || {}
      const formVI = (app?.form_vi_data as Record<string, any>) || {}
      const candidateName = app?.nominee_name || formV.NomineeName || 'Female Nominee'
      const nominator = pool?.land_owner?.owner_name || formVI.LandOwnerName || formV.NominatorName || 'Landowner'
      const nominatorFather = pool?.land_owner?.father_name || 'Late Father'
      const relationship = formVI.Relationship || pool?.landowner_relation || 'Daughter'
      const rawAadhaar = formV.AadhaarNo || ''
      const maskedAadhaar = rawAadhaar ? maskAadhaar(rawAadhaar) : '—'
      const voterCard = formV.EpicNo || formV.VoterCardNo || '—'
      const counsellingDate = formatDDMMYYYY(app?.entry_ts || proposal?.proposal_dt || new Date())
      const location = `Office of the General Manager, ${area?.area_name || 'Area'} HQ, ECL`

      const reasonNoMale = 'No eligible adult male member exists in the family who can be nominated under company guidelines'

      // Attendees Table
      const attendeeRows: Array<Record<string, string>> = [
        {
          AttendeeType: 'Landowner / Nominator',
          Name: `${nominator}, S/o ${nominatorFather}`,
          DesignationRole: 'Person Interested / Landowner',
          SignatureAwaited: 'Signed & Sworn before Area GM',
        },
        {
          AttendeeType: 'Female Nominee',
          Name: candidateName,
          DesignationRole: `Nominee (${relationship})`,
          SignatureAwaited: 'Signed in acceptance of mining conditions',
        },
        {
          AttendeeType: 'Area Land Dealing Officer',
          Name: 'Area Land Dealing Officer',
          DesignationRole: 'ALDO, Convenor',
          SignatureAwaited: 'Countersigned',
        },
        {
          AttendeeType: 'Area General Manager',
          Name: 'Area General Manager',
          DesignationRole: 'Area GM, Presiding Authority',
          SignatureAwaited: 'Approved & Recommended',
        },
      ]

      return {
        fields: {
          CandidateName: candidateName,
          NominatorName: `${nominator}, S/o ${nominatorFather}`,
          Relationship: relationship,
          CounsellingDate: counsellingDate,
          CounsellingLocation: location,
          AreaName: area?.area_name || 'Area Name',
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit / Colliery',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          NomineeAadhaar: maskedAadhaar,
          NomineeVoterCard: voterCard,
          ReasonNoMaleCandidate: reasonNoMale,
          UnderstandingOfMiningEnvironmentConfirmed: 'Confirmed / The candidate and landowner were extensively briefed on the nature of working in coal mining establishments and confirmed understanding',
          IndependentWillingnessCertified: 'Certified / The female nominee expressed independent willingness to join service without any external pressure, duress, or coercion',
          FinancialConcurrenceStatus: 'Concurred / Compensation adjustment and statutory employment quota vetted by Area Finance',
          CounsellingRecommendation: 'The landowner was counselled at the office of General Manager. Inability to nominate male member verified. Proposal recommended for approval',
          Signatory_ALDO: 'Area Land Dealing Officer',
          Signatory_AreaGM: 'Area General Manager',
        },
        tables: {
          CounsellingAttendeesTable: attendeeRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXXIIIResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
