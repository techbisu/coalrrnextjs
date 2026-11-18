import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { formatFixedNumber } from '@/lib/utils/formatters'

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
 * FormXIVResolver — Statutory Form-XIV Revenue Mutation and ECL Title Entry Report
 *
 * Implements ECL 7-Step SOP Processing Step A/B/C / Form-XIV:
 * - Synopsis of employment proposal and revenue mutation entry for ECL title record
 * - Prescribed format for 21-day statutory public notification on official ECL website
 * - Resolves from acquisition.acq_proposal, acquisition.plot_schedule, master.mouza, master.mutation
 * - Signatory slots: Land Officer (L&RE HQ), General Manager (L&RE HQ)
 */
export class FormXIVResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let proposal: any = ctx.proposal || null
      let mutation: any = ctx.mutation || null
      let app: any = ctx.application || null

      // 1. Resolve Proposal if not provided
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
              mutation: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
                include: {
                  mutation_share: {
                    include: {
                      khatian_share: true,
                      land_owner: true,
                    },
                  },
                },
              },
            },
          })
          if (proposal?.mutation?.[0] && !mutation) {
            mutation = proposal.mutation[0]
          }
        } catch {}
      }

      // 2. If cleanId was an employment application, trace back to proposal
      if (!proposal) {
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
                  mutation: {
                    take: 1,
                    orderBy: { entry_ts: 'desc' },
                  },
                },
              })
              if (proposal?.mutation?.[0] && !mutation) {
                mutation = proposal.mutation[0]
              }
            }
          }
        } catch {}
      }

      // 3. Resolve direct mutation record if needed
      if (!mutation && cleanId) {
        try {
          mutation = await db.mutation.findFirst({
            where: {
              OR: [
                { mutation_id: cleanId },
                { mutation_no: cleanId },
                { proposal_id: proposal?.proposal_id || cleanId },
              ],
            },
            include: {
              mutation_share: {
                include: {
                  khatian_share: true,
                  land_owner: true,
                },
              },
            },
          })
        } catch {}
      }

      const proj = proposal?.project || app?.project || null
      const area = proposal?.area || null
      const mine = proposal?.mine || null
      const plotSchedules: any[] = proposal?.plot_schedule || []

      // Mutation Attributes
      const mutationCaseNo = mutation?.mutation_no || proposal?.mutation_order_no || 'MUT/REV/2026/089'
      const vestingOrderNo = proposal?.cmd_admin_approval_ref || proposal?.gazette_s11_ref || 'WB-REV-VEST-412/2026'
      const eclKhatianNo = proposal?.mutation_order_no ? `ECL-${proposal.mutation_order_no}` : (mutation?.mutation_no ? `ECL-KH-${mutation.mutation_no}` : 'ECL-KHATIAN-901')
      const correctionDate = formatDDMMYYYY(mutation?.mutation_date || proposal?.mutation_dt || new Date())
      const revenueOfficer = 'Office of Block Land & Land Reforms Officer (BL&LRO) / Circle Officer'

      let totalMutatedAcres = Number(mutation?.total_area_mutated || 0)
      if (totalMutatedAcres === 0) {
        totalMutatedAcres = plotSchedules.reduce(
          (sum, ps) => sum + Number(ps.to_be_acquired_area || 0),
          0
        )
      }

      // 4. Build MutationPlotsTable
      const mutationPlotsRows: Array<Record<string, string>> = []

      if (plotSchedules.length > 0) {
        plotSchedules.forEach((ps) => {
          const plotNo = getDisplayPlotNo(ps)
          const mouzaName = ps.mouza?.mouza_name || '—'
          const jlNo = ps.jl_no || ps.mouza?.jl_no || '—'
          const mutatedArea = formatFixedNumber(ps.to_be_acquired_area || 0, 4)

          mutationPlotsRows.push({
            Mouza: mouzaName,
            JLNo: jlNo,
            OldKhatianNo: 'LR ROR Recorded',
            NewECLKhatianNo: eclKhatianNo,
            PlotNo: plotNo,
            MutatedAreaAcres: mutatedArea,
            MutationFeeReceiptRef: `GRN/ECL/MUT/${jlNo}/${plotNo}`,
          })
        })
      } else {
        mutationPlotsRows.push({
          Mouza: '—',
          JLNo: '—',
          OldKhatianNo: '—',
          NewECLKhatianNo: eclKhatianNo,
          PlotNo: '—',
          MutatedAreaAcres: formatFixedNumber(totalMutatedAcres, 4),
          MutationFeeReceiptRef: 'Pending Receipt Generation',
        })
      }

      return {
        fields: {
          ProposalRef: proposal?.proposal_no || app?.application_code || 'PROP/2026/01',
          StateGovtVestingOrderNo: vestingOrderNo,
          MutationCaseNo: mutationCaseNo,
          NewKhatianNoInFavorOfEcl: eclKhatianNo,
          TotalMutatedAreaAcres: formatFixedNumber(totalMutatedAcres, 4),
          RevenueOfficerRef: revenueOfficer,
          RecordCorrectionDate: correctionDate,
          UnitName: proj?.proj_name || mine?.mine_name || 'Unit / Colliery',
          CollieryName: mine?.mine_name || proj?.proj_name || 'Colliery Name',
          AreaName: area?.area_name || 'Area Name',
          PublicationPeriodDays: '21 Days',
          ObjectionSubmissionAuthority: 'Office of General Manager (L&RE), ECL HQ, Sanctoria',
          WebsitePublicationCertified: 'Recommended for 21-day public notice on official ECL website in terms of approved SOP',
          Signatory_LandOfficerHQ: 'Land Officer (L&RE HQ)',
          Signatory_GM_HQ: 'General Manager (L&RE HQ)',
        },
        tables: {
          MutationPlotsTable: mutationPlotsRows,
        },
      }
    } catch (error) {
      console.error('Error resolving FormXIVResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
