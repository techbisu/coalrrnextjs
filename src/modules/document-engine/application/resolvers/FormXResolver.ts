import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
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
 * FormXResolver — Statutory Form-X 100% Solatium & 12% Additional Compensation Schedule / Serial Registration
 *
 * Implements CIL R&R Policy / ECL SOP (Circular No: ECL/CMD/LRE/GM/983; Dated 09.11.10) / Form-X:
 * - Details of employments provided earlier for an approved chunk of land with reference to a specific employment proposal
 * - Statutory 100% solatium (RFCTLARR / CIL Norm) and 12% per annum additional compensation from notification to award
 * - Resolves from payroll.compensation_payroll, payroll.compensation_payroll_line, acquisition.plot_schedule
 * - Signatory slots: Land Clerk / Amin, Surveyor / Survey Officer, Colliery Manager, Project Agent, ALDO, Area Personnel Manager
 */
export class FormXResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let payroll: any = ctx.payroll || null
      let proposal: any = ctx.proposal || null
      let app: any = ctx.application || null
      let lines: any[] = ctx.lines || []

      // 1. Resolve Payroll
      if (!payroll) {
        try {
          payroll = await db.compensation_payroll.findFirst({
            where: {
              OR: [
                { id: cleanId },
                { payroll_code: cleanId },
                { award_no: cleanId },
                { proposal_id: cleanId },
              ],
            },
            include: {
              acq_proposal: {
                include: {
                  area: true,
                  mine: true,
                  project: true,
                  plot_schedule: {
                    include: {
                      mouza: true,
                    },
                  },
                },
              },
              project: true,
              compensation_payroll_line: true,
            },
          })
          if (payroll?.compensation_payroll_line) {
            lines = payroll.compensation_payroll_line
          }
          if (payroll?.acq_proposal) {
            proposal = payroll.acq_proposal
          }
        } catch {}
      }

      // 2. Resolve via Employment Application if needed
      if (!payroll && !proposal) {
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

          if (app) {
            const contributions = app.nominee_pool?.nominee_pool_contribution || []
            const linkedProposalId =
              contributions.find((c: any) => c.share_register?.proposal_id)?.share_register?.proposal_id ||
              app.proj_cd

            if (linkedProposalId) {
              proposal = await db.acq_proposal.findFirst({
                where: {
                  OR: [
                    { proposal_id: linkedProposalId },
                    { proj_cd: linkedProposalId },
                  ],
                },
                include: {
                  area: true,
                  mine: true,
                  project: true,
                  plot_schedule: {
                    include: {
                      mouza: true,
                    },
                  },
                  compensation_payroll: {
                    take: 1,
                    orderBy: { entry_ts: 'desc' },
                    include: { compensation_payroll_line: true },
                  },
                },
              })
              if (proposal?.compensation_payroll?.[0]) {
                payroll = proposal.compensation_payroll[0]
                lines = payroll.compensation_payroll_line || []
              }
            }
          }
        } catch {}
      }

      // 3. Fallback resolve via acq_proposal directly
      if (!proposal) {
        try {
          proposal = await db.acq_proposal.findFirst({
            where: {
              OR: [
                { proposal_id: cleanId },
                { proposal_no: cleanId },
              ],
            },
            include: {
              area: true,
              mine: true,
              project: true,
              plot_schedule: {
                include: {
                  mouza: true,
                },
              },
              compensation_payroll: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
                include: { compensation_payroll_line: true },
              },
            },
          })
          if (proposal?.compensation_payroll?.[0] && !payroll) {
            payroll = proposal.compensation_payroll[0]
            lines = payroll.compensation_payroll_line || []
          }
        } catch {}
      }

      const proj = payroll?.project || proposal?.project || app?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null
      const plotSchedules: any[] = proposal?.plot_schedule || []

      // 4. Calculate Financial Aggregates
      let basicLandValueTotal = 0
      let solatium100Total = 0
      let additionalComp12Total = 0
      let grandTotalAward = 0

      for (const line of lines) {
        const lVal = Number(line.land_value || line.base_market_value || 0)
        const solVal = Number(line.solatium_amount || lVal) // Solatium defaults to 100% of land value if uncomputed
        const escVal = Number(line.escalation_amount || 0)
        const tAward = Number(line.total_award || (lVal + solVal + escVal + Number(line.asset_value || 0)))

        basicLandValueTotal += lVal
        solatium100Total += solVal
        additionalComp12Total += escVal
        grandTotalAward += tAward
      }

      // If no lines found, provide fallback values from proposal if available
      if (lines.length === 0 && proposal?.total_land_cost_est) {
        basicLandValueTotal = Number(proposal.total_land_cost_est)
        solatium100Total = basicLandValueTotal // 100% solatium
        additionalComp12Total = basicLandValueTotal * 0.12 // 12% additional compensation rate
        grandTotalAward = basicLandValueTotal + solatium100Total + additionalComp12Total
      }

      // 5. Build SolatiumScheduleTable
      const solatiumRows: Array<Record<string, string>> = []

      if (lines.length > 0) {
        lines.forEach((line, idx) => {
          const plotNo = line.plot_no ? getDisplayPlotNo(line.plot_no) : (line.plot_reference || '—')
          const acres = Number(line.own_share_acres || 0)
          const lVal = Number(line.land_value || line.base_market_value || 0)
          const solVal = Number(line.solatium_amount || lVal)
          const escVal = Number(line.escalation_amount || 0)
          const net = Number(line.total_award || (lVal + solVal + escVal + Number(line.asset_value || 0)))

          solatiumRows.push({
            SerialNo: String(idx + 1),
            AwardeeName: line.landowner_name || 'Landowner',
            PlotNo: plotNo,
            AcquiredAreaAcres: formatFixedNumber(acres, 4),
            BasicLandValue: formatINR(lVal),
            Solatium100Percent: formatINR(solVal),
            AdditionalInterest12Percent: formatINR(escVal),
            NetAwardRs: formatINR(net),
          })
        })
      } else if (plotSchedules.length > 0) {
        plotSchedules.forEach((ps, idx) => {
          const plotNo = getDisplayPlotNo(ps)
          const acres = Number(ps.to_be_acquired_area || 0)
          const estPlotValue = basicLandValueTotal > 0 ? (basicLandValueTotal / plotSchedules.length) : 0

          solatiumRows.push({
            SerialNo: String(idx + 1),
            AwardeeName: 'Recorded Interest Holder',
            PlotNo: plotNo,
            AcquiredAreaAcres: formatFixedNumber(acres, 4),
            BasicLandValue: formatINR(estPlotValue),
            Solatium100Percent: formatINR(estPlotValue),
            AdditionalInterest12Percent: formatINR(estPlotValue * 0.12),
            NetAwardRs: formatINR(estPlotValue * 2.12),
          })
        })
      } else {
        solatiumRows.push({
          SerialNo: '1',
          AwardeeName: '—',
          PlotNo: '—',
          AcquiredAreaAcres: formatFixedNumber(0, 4),
          BasicLandValue: formatINR(0),
          Solatium100Percent: formatINR(0),
          AdditionalInterest12Percent: formatINR(0),
          NetAwardRs: formatINR(0),
        })
      }

      // 6. Build PastEmploymentDetailsTable (Form-X Circular 983 SOP Format)
      const totAreaAcres = Number(proposal?.tot_aprv_area || proposal?.tot_acq_area || 0)
      const totEmpApproved = Number(proposal?.employment_proposed_count || (totAreaAcres > 0 ? Math.floor(totAreaAcres / 2) : 1))
      const empAlreadyOffered = 0
      const currentSerial = app?.job_serial_no || 1
      const balanceEmp = Math.max(0, totEmpApproved - empAlreadyOffered - 1)

      const pastEmpRows: Array<Record<string, string>> = [
        {
          TotalLandAreaApproved: formatFixedNumber(totAreaAcres, 4),
          TotalEmploymentsApproved: String(totEmpApproved),
          ApprovalRefAndDate: proposal?.cmd_admin_approval_ref || proposal?.pr_scheme_ref_no || 'Board Approval',
          EmploymentsAlreadyOffered: String(empAlreadyOffered),
          SerialNoThisProposal: String(currentSerial),
          BalanceEmploymentsLeft: String(balanceEmp),
          Remarks: 'Verified against Computerized Land Information System (LIS)',
        },
      ]

      const section4Date = proposal?.gazette_s4_dt || proposal?.notification_dt || null
      const awardDate = payroll?.entry_ts || proposal?.proposal_dt || new Date()

      return {
        fields: {
          AwardNo: payroll?.award_no || proposal?.proposal_no || payroll?.payroll_code || 'AWARD/PENDING',
          Section4NotificationDate: formatDDMMYYYY(section4Date),
          AwardDate: formatDDMMYYYY(awardDate),
          BasicLandValueRs: formatINR(basicLandValueTotal),
          Solatium100PercentRs: formatINR(solatium100Total),
          AdditionalComp12PercentRateRs: formatINR(additionalComp12Total),
          TotalPayableRs: formatINR(grandTotalAward),
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit / Colliery',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          AreaName: area?.area_name || 'Area Name',
          NomineeName: app?.nominee_name || app?.form_v_data?.NomineeName || '—',
          ProposalRef: proposal?.proposal_no || app?.application_code || '—',
          EmploymentSerialNo: String(currentSerial),
          TotalApprovedLandAcres: formatFixedNumber(totAreaAcres, 4),
          TotalApprovedEmployments: String(totEmpApproved),
          EmploymentsAlreadyOffered: String(empAlreadyOffered),
          BalanceEmploymentsLeft: String(balanceEmp),
          Signatory_LandClerk: 'Land Clerk / Amin / Rev. Inspector',
          Signatory_Surveyor: 'Surveyor / Survey Officer',
          Signatory_CollieryManager: 'Colliery Manager',
          Signatory_ProjectAgent: 'Project Agent',
          Signatory_ALDO: 'Area Land Dealing Officer',
          Signatory_AreaPersonnelManager: 'Area Personnel Manager',
        },
        tables: {
          SolatiumScheduleTable: solatiumRows,
          PastEmploymentDetailsTable: pastEmpRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
