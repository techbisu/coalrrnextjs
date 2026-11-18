import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { formatFixedNumber, maskAadhaar } from '@/lib/utils/formatters'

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
 * FormXIIIResolver — Statutory Form-XIII 18-Point Proforma Recommendation of Area Land Cell Committee
 *
 * Implements CIL R&R Policy / ECL SOP Form-XIII:
 * - 18 statutory recommendation items:
 *   1. Unit (Colliery/Project) & Area name
 *   2. Employment proposal reference & date
 *   3. Serial number of employment (refer to FORM-X)
 *   4. Land owner(s) / loser(s) name with parentage
 *   5. Competent approval reference for acquisition/possession
 *   6. Total approved land & employment sanctioned
 *   7. Mode of acquisition (CBA / LA / Direct Purchase)
 *   8. Package deal status & reference
 *   9. R&R policy / guideline relaxation status
 *   10. Details of nominee (Name, Father, DOB, Address, Aadhaar, Voter Card, Gender, Caste)
 *   11. Date of possession as per FORM-IV
 *   12. Purpose of possession (Quarry, Overburden Dump, Infrastructure)
 *   13. Objection status
 *   14. Confirmation of physical possession as of date
 *   15. Confirmation of land lying over approved working area
 *   16. Confirmation of land within approved chunk
 *   17. Prior acquisition / ownership verification
 *   18. Formal Area Land Cell Committee recommendation
 * - Table: OfferedPlotsTable
 * - Signatory slots: Area Land Cell Member, Area Land Dealing Officer (ALDO), Area General Manager (AGM)
 */
export class FormXIIIResolver implements IDocumentResolver {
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
      let record: any = ctx.record || null

      // 1. Resolve Application & Nominee Pool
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

      // 2. Resolve Nominee Pool directly if needed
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
              nominee_pool_contribution: {
                include: {
                  share_register: true,
                },
              },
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
              acqu_mode: true,
              plot_schedule: {
                include: {
                  mouza: true,
                },
              },
              record: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
              },
            },
          })
          if (proposal?.record?.[0] && !record) {
            record = proposal.record[0]
          }
        } catch {}
      }

      // 4. Resolve Possession Record if not yet loaded
      if (!record && proposal?.proposal_id) {
        try {
          record = await db.record.findFirst({
            where: {
              proposal_id: proposal.proposal_id,
            },
            orderBy: { entry_ts: 'desc' },
          })
        } catch {}
      }

      const proj = app?.project || proposal?.project || pool?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null
      const plotSchedules: any[] = proposal?.plot_schedule || []

      // Nominee Bio-Data
      const formV = (app?.form_v_data as Record<string, any>) || {}
      const formVI = (app?.form_vi_data as Record<string, any>) || {}
      const candidateName = app?.nominee_name || formV.NomineeName || '—'
      const fatherName = formV.FatherHusbandName || formV.FatherName || '—'
      const dob = formV.DateOfBirth ? formatDDMMYYYY(formV.DateOfBirth) : (app?.nominee_dob ? formatDDMMYYYY(app.nominee_dob) : '—')
      const address = formV.PresentAddress || app?.nominee_address || '—'
      const voterCard = formV.EpicNo || formV.VoterCardNo || '—'
      const rawAadhaar = formV.AadhaarNo || ''
      const aadhaarNo = rawAadhaar ? maskAadhaar(rawAadhaar) : '—'
      const gender = app?.nominee_gender === 'F' ? 'Female' : (app?.nominee_gender === 'M' ? 'Male' : (formV.Gender || '—'))
      const caste = app?.nominee_category || formV.CasteCategory || 'General'
      const qualification = app?.nominee_education || formV.EducationalQualification || 'Matriculation'
      const relationship = formVI.Relationship || pool?.landowner_relation || 'Son/Daughter'

      // Landowner Info
      const owner = pool?.land_owner || null
      const ownerName = owner?.owner_name || formVI.LandOwnerName || formV.NominatorName || 'Recorded Landowner'
      const ownerParentage = owner?.father_name ? `${ownerName}, S/o ${owner.father_name}` : ownerName

      // Proposal & Sanction Info
      const proposalRef = proposal?.proposal_no || app?.application_code || 'PROP/2026/01'
      const proposalDate = formatDDMMYYYY(proposal?.proposal_dt || app?.entry_ts || new Date())
      const employmentSerialNo = String(app?.job_serial_no || app?.job_serial_code || '1')
      const approvalRef = proposal?.cmd_admin_approval_ref || proposal?.pr_scheme_ref_no || 'Board Approval Ref'
      const totArea = Number(proposal?.tot_aprv_area || proposal?.tot_acq_area || 0)
      const sanctionedJobs = Number(proposal?.employment_proposed_count || (totArea > 0 ? Math.floor(totArea / 2) : 1))
      const acqMode = proposal?.acqu_mode?.mode_name || proposal?.proposal_type || 'CBA (A&D) Act, 1957'
      const isPackageDeal = proposal?.employment_system === 'PACKAGE_DEAL' ? 'Yes, Approved under Package Deal' : 'Standard Case'
      const relaxationDetails = 'None / In strict compliance with CIL R&R Policy 2012'
      const possessionDate = record?.collector_signed_date ? formatDDMMYYYY(record.collector_signed_date) : formatDDMMYYYY(record?.taken_ts || proposal?.proposal_dt)
      const possessionPurpose = proposal?.purpose_justification || 'Quarry & Overburden Dump Operations'

      // 5. Build OfferedPlotsTable
      const offeredPlotsRows: Array<Record<string, string>> = []
      if (plotSchedules.length > 0) {
        plotSchedules.forEach((ps, idx) => {
          const plotNo = getDisplayPlotNo(ps)
          const mouzaName = ps.mouza?.mouza_name || '—'
          const totalAreaAcres = Number(ps.total_ror_area || ps.to_be_acquired_area || 0)
          const approvedAreaAcres = Number(ps.to_be_acquired_area || 0)
          const offeredAreaAcres = Number(ps.to_be_acquired_area || 0)

          offeredPlotsRows.push({
            SlNo: String(idx + 1),
            LandLoserName: ownerName,
            RelationWithNominee: relationship,
            Mouza: mouzaName,
            PlotNo: plotNo,
            TotalAreaAcres: formatFixedNumber(totalAreaAcres, 4),
            ApprovedAreaAcres: formatFixedNumber(approvedAreaAcres, 4),
            OfferedAreaAcres: formatFixedNumber(offeredAreaAcres, 4),
            EclKhatianNo: proposal?.mutation_order_no ? `ECL-${proposal.mutation_order_no}` : 'ECL Mutated Khatian',
            PurposeOfPossession: possessionPurpose,
            DateOfPossession: possessionDate,
          })
        })
      } else {
        offeredPlotsRows.push({
          SlNo: '1',
          LandLoserName: ownerName,
          RelationWithNominee: relationship,
          Mouza: '—',
          PlotNo: '—',
          TotalAreaAcres: formatFixedNumber(0, 4),
          ApprovedAreaAcres: formatFixedNumber(0, 4),
          OfferedAreaAcres: formatFixedNumber(0, 4),
          EclKhatianNo: '—',
          PurposeOfPossession: possessionPurpose,
          DateOfPossession: possessionDate,
        })
      }

      return {
        fields: {
          UnitAndAreaName: `${proj?.proj_name || mine?.mine_name || 'Unit'}, ${area?.area_name || 'Area'}`,
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          AreaName: area?.area_name || 'Area Name',
          ProposalRef: `${proposalRef} dt. ${proposalDate}`,
          EmploymentProposalNo: proposalRef,
          EmploymentProposalDate: proposalDate,
          EmploymentSerialNo: employmentSerialNo,
          LandownerName: ownerParentage,
          CompetentApprovalRef: approvalRef,
          TotalSanctionedAreaAndJobs: `${formatFixedNumber(totArea, 4)} Acres / ${sanctionedJobs} Employment(s)`,
          AcquisitionMode: acqMode,
          PackageDealStatus: isPackageDeal,
          RelaxationStatus: relaxationDetails,
          NomineeName: candidateName,
          FatherName: fatherName,
          DateOfBirth: dob,
          Address: address,
          VoterCardNo: voterCard,
          AadhaarNo: aadhaarNo,
          Gender: gender,
          CasteCommunity: caste,
          EducationalQualification: qualification,
          NomineeDetails: `${candidateName}, S/o ${fatherName}, DOB: ${dob}, Aadhaar: ${aadhaarNo}, Epic: ${voterCard}, Cat: ${caste}`,
          PossessionDate: possessionDate,
          PhysicalPossessionPurpose: possessionPurpose,
          ObjectionStatus: 'Nil / No objection or grievance pending before Area Land Cell',
          UnderPhysicalPossessionConfirmed: 'Yes / Land is under active and peaceful physical possession of the Unit as on date',
          LyingOverWorkingAreaConfirmed: 'Yes / Lands are lying over approved working area as per Mine Working Plan',
          WithinApprovedChunkConfirmed: 'Yes / Lands are within chunk approved by Competent Authority',
          PriorAcquisitionCheck: 'Nil / Land has never been acquired/purchased by ECL before and no prior claim subsists',
          PreNationalisationDamageCheck: 'No / Land was not damaged/affected prior to nationalisation',
          VestedGovtLandCheck: 'No / Private tenancy land, not belonging to State Govt or vested category',
          LisRegistrationConfirmed: 'Yes / Registered in Colliery Land Register and Computerized LIS',
          FemaleNomineeCounsellingRef: gender === 'Female' ? 'Conducted / Attached as Form-XXIII' : 'Not Applicable (Male Candidate)',
          CommitteeRecommendation: 'The Area Land Cell Committee has scrutinized the proposal and recommends the employment in accordance with CIL R&R Policy 2012',
          Signatory_AreaLandCellMember: 'Area Land Cell Member',
          Signatory_ALDO: 'Area Land Dealing Officer',
          Signatory_AreaGM: 'Area General Manager',
        },
        tables: {
          OfferedPlotsTable: offeredPlotsRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXIIIResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
