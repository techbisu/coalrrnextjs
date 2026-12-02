/**
 * src/modules/document-engine/application/resolvers/FormXIXResolver.ts
 *
 * FormXIXResolver — R&R Master Plan (Form XIX).
 *
 * Per the R&R Manual §4, Form XIX is the R&R Master Plan document that
 * consolidates all resettlement and rehabilitation entitlements for a
 * project into a single statutory master plan. It is generated on award
 * publication and serves as the reference document for M8 convergence.
 *
 * Template Code: FORM_XIX
 *
 * Produces:
 *   - Project-level R&R summary (total families, total award, award number)
 *   - Per-family entitlement breakdown (housing, shifting, subsistence, etc.)
 *   - Mode-specific statutory references (CBA / RFCTLARR / DP)
 *   - Plot allotment status for colony resettlement
 *   - Authorized signatory blocks (Land Clerk, Survey Officer, Project Officer)
 */
import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import Decimal from 'decimal.js'

/**
 * Builds a per-family entitlement row from payroll line data.
 */
function buildEntitlementRow(line: any): Record<string, string | number> {
  return {
    paf_id: line.paf_id || 'N/A',
    beneficiary_name: line.payee_name || line.beneficiary_name || 'N/A',
    entitlement_type: line.entitlement_type || line.line_kind || 'GRANT',
    asset_description: line.asset_description || '—',
    amount: new Decimal(line.amount || line.valuation_amount || '0').toFixed(2),
    statutory_ref: line.pwd_rate_reference || 'R&R Manual',
    vulnerability_flag: line.vulnerability_flag || '—',
  }
}

export class FormXIXResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const ctx = (context && context.form_data) ? context.form_data : (context || {})

      // applicationId can be a payroll_id or proposal_id
      const payrollId = ctx.payroll_id || applicationId
      const proposalId = ctx.proposal_id

      // Fetch payroll with proposal context (lines queried separately)
      const payroll = await db.payroll.findUnique({
        where: { id: payrollId },
        include: {
          acq_proposal: {
            include: {
              project: true,
              area: true,
              mine: true,
            },
          },
        },
      })

      if (!payroll) {
        return {
          fields: {
            ProjectName: 'N/A',
            ProjectCode: 'N/A',
            AwardNo: 'N/A',
            AwardDate: 'N/A',
            TotalFamilies: '0',
            TotalAward: '0.00',
            AcquisitionMode: 'N/A',
            StatutoryFramework: 'N/A',
            PreparedBy: 'N/A',
            QrPayload: 'N/A',
          },
          tables: { RREntitlementSchedule: [] },
        }
      }

      const awardNo = payroll.rr_award_no || 'PENDING'
      const totalAward = new Decimal(payroll.total_award || '0').toFixed(2)
      const awardDate = new Date().toLocaleDateString('en-IN')

      const proposal = payroll.acq_proposal
      const projectName = proposal?.project?.projNm || 'N/A'
      const projectCode = proposal?.proj_cd || 'N/A'
      const areaName = proposal?.area?.area_en || 'N/A'
      const mineName = proposal?.mine?.mine_en || 'N/A'

      // Fetch payroll lines for this payroll (queried separately — no Prisma relation)
      const payrollLines = await db.payroll_line.findMany({
        where: { payroll_id: payrollId },
        orderBy: { paf_id: 'asc' },
      })

      // Determine acquisition mode
      const acqModeId = payroll.acq_mode_id
      let acquisitionMode = 'CBA'
      let statutoryFramework = 'CIL R&R Policy 2012'
      if (acqModeId) {
        try {
          const modeRow = await db.acqu_mode.findUnique({
            where: { acq_mode_id: BigInt(acqModeId) },
            select: { aquisition_method: true },
          })
          const method = modeRow?.aquisition_method || ''
          const upper = String(method).toUpperCase()
          if (upper.includes('RFCTLARR') || upper.includes('RIGHT TO FAIR')) {
            acquisitionMode = 'RFCTLARR'
            statutoryFramework = 'RFCTLARR Act 2013, Schedule II'
          } else if (upper.includes('DP') || upper.includes('DIRECT PURCHASE')) {
            acquisitionMode = 'DP'
            statutoryFramework = 'Direct Purchase (Consolidated Package)'
          } else {
            acquisitionMode = 'CBA'
            statutoryFramework = 'CIL R&R Policy 2012'
          }
        } catch {
          acquisitionMode = 'CBA'
          statutoryFramework = 'CIL R&R Policy 2012'
        }
      }

      // Build per-family entitlement table
      const entitlementRows = (payrollLines || []).map(buildEntitlementRow)

      // Aggregate by family
      const familyTotals = new Map<string, { name: string; total: Decimal }>()
      for (const row of entitlementRows) {
        const pafId = String(row.paf_id)
        const existing = familyTotals.get(pafId)
        const amount = new Decimal(String(row.amount))
        if (existing) {
          existing.total = existing.total.plus(amount)
        } else {
          familyTotals.set(pafId, { name: String(row.beneficiary_name), total: amount })
        }
      }

      const totalFamilies = familyTotals.size

      // Build QR payload for document verification
      const qrPayload = JSON.stringify({
        doc_type: 'FORM_XIX',
        award_no: awardNo,
        payroll_id: payrollId,
        total_award: totalAward.toString(),
        project_code: projectCode,
        acquisition_mode: acquisitionMode,
        generated_at: new Date().toISOString(),
      })

      // Determine signatory placeholders based on workflow state
      const isAwardApproved = payroll.state === 'RNR_AWARD_APPROVED'

      return {
        fields: {
          ProjectName: projectName,
          ProjectCode: projectCode,
          AreaName: areaName,
          MineName: mineName,
          AwardNo: awardNo,
          AwardDate: awardDate,
          TotalFamilies: String(totalFamilies),
          TotalAward: totalAward,
          AcquisitionMode: acquisitionMode,
          StatutoryFramework: statutoryFramework,
          QrPayload: qrPayload,
          QrData: qrPayload,
          PreparedBy: isAwardApproved ? 'CMD / Competent Authority' : 'Drafting Officer',
          VerifiedBy: isAwardApproved ? 'General Manager' : 'Pending Verification',
          SanctionedBy: isAwardApproved ? 'CMD' : 'Pending Sanction',
        },
        tables: {
          RREntitlementSchedule: entitlementRows.length > 0 ? entitlementRows : [
            {
              paf_id: 'N/A',
              beneficiary_name: 'No families materialized yet',
              entitlement_type: '—',
              asset_description: '—',
              amount: '0.00',
              statutory_ref: '—',
              vulnerability_flag: '—',
            },
          ],
          FamilySummary: Array.from(familyTotals.entries()).map(([pafId, info]) => ({
            paf_id: pafId,
            beneficiary_name: info.name,
            total_entitlement: info.total.toFixed(2),
          })),
        },
      }
    } catch (err) {
      console.error('Error resolving FormXIXResolver:', err)
      return {
        fields: {
          ProjectName: 'N/A',
          ProjectCode: 'N/A',
          AwardNo: 'N/A',
          AwardDate: 'N/A',
          TotalFamilies: '0',
          TotalAward: '0.00',
          AcquisitionMode: 'N/A',
          StatutoryFramework: 'N/A',
          PreparedBy: 'N/A',
          QrPayload: 'N/A',
        },
        tables: { RREntitlementSchedule: [] },
      }
    }
  }
}
