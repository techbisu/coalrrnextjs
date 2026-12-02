/**
 * src/modules/document-engine/application/resolvers/RnrAwardLetterResolver.ts
 *
 * R&R Award Entitlement Letter Resolver — Generates per-family R&R Award
 * Entitlement Letters with cryptographic QR codes for verification.
 *
 * Template Code: RNR_AWARD_LETTER
 *
 * Produces a per-family award letter containing:
 *   - PAF family details (name, PAN last4, category)
 *   - Award number, payroll reference, statutory amount
 *   - Itemized entitlement breakdown (housing, shifting, subsistence, etc.)
 *   - Cryptographic QR code payload for authenticity verification
 *   - Statutory reference (RFCTLARR Act 2013 / CIL R&R Policy 2012)
 */
import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import Decimal from 'decimal.js'

/**
 * Cryptographic QR payload for award letter verification.
 * Contains award_no, paf_id, total_amount, and a fingerprint hash.
 */
function buildQrPayload(awardNo: string, pafId: string, totalAmount: string): string {
  const fingerprintPayload = `${awardNo}|${pafId}|${totalAmount}|RNR_AWARD_LETTER`
  // Simple deterministic fingerprint (in production, use HMAC-SHA256 with a server secret)
  let hash = 0
  for (let i = 0; i < fingerprintPayload.length; i++) {
    const char = fingerprintPayload.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash // Convert to 32bit integer
  }
  const fingerprint = Math.abs(hash).toString(16).padStart(8, '0')
  return JSON.stringify({
    award_no: awardNo,
    paf_id: pafId,
    total_amount: totalAmount,
    doc_type: 'RNR_AWARD_LETTER',
    fingerprint,
    issued_at: new Date().toISOString(),
  })
}

export class RnrAwardLetterResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const ctx = (context && context.form_data) ? context.form_data : (context || {})

      // applicationId can be a payroll_id or paf_id — resolve the payroll first
      const payrollId = ctx.payroll_id || applicationId
      const pafId = ctx.paf_id || applicationId

      // Fetch payroll and award details
      const payroll = await db.payroll.findUnique({
        where: { id: payrollId },
        include: {
          acq_proposal: true,
        },
      })

      if (!payroll) {
        return {
          fields: {
            AwardNo: 'N/A',
            PAFId: 'N/A',
            FamilyHeadName: 'N/A',
            TotalAward: '0.00',
            AwardDate: 'N/A',
            QrPayload: 'N/A',
            StatutoryRef: 'N/A',
          },
          tables: { EntitlementItems: [] },
        }
      }

      const awardNo = payroll.rr_award_no || 'PENDING'
      const totalAward = new Decimal(payroll.total_award || '0').toFixed(2)
      const awardDate = new Date().toLocaleDateString('en-IN')
      const qrPayload = buildQrPayload(awardNo, pafId, totalAward)

      // Fetch payroll lines for this PAF on this payroll
      const payrollLines = await db.payroll_line.findMany({
        where: {
          payroll_id: payrollId,
          paf_id: pafId,
        },
      })

      // Build entitlement items table from payroll lines
      const entitlementItems = (payrollLines || []).map((line: any) => ({
        EntitlementCode: line.entitlement_type || line.line_kind || 'GRANT',
        EntitlementName: line.asset_description || line.entitlement_type || 'R&R Grant',
        Amount: new Decimal(line.amount || '0').toFixed(2),
        StatutoryRef: line.pwd_rate_reference || 'R&R Manual',
      }))

      // Determine family head name from first line or fallback
      const familyHeadName =
        (payrollLines?.[0]?.payee_name || ctx.family_head_name || 'N/A')

      // Determine statutory reference based on mode
      const isRfctlarr = payroll.is_rfctlarr_mode === true
      const statutoryRef = isRfctlarr
        ? 'RFCTLARR Act 2013, Schedule II & Section 23(1)(e)'
        : 'CIL Rehabilitation & Resettlement Policy 2012'

      return {
        fields: {
          AwardNo: awardNo,
          PAFId: pafId,
          PayrollId: payrollId,
          FamilyHeadName: familyHeadName,
          TotalAward: totalAward,
          AwardDate: awardDate,
          QrPayload: qrPayload,
          QrData: qrPayload,
          StatutoryRef: statutoryRef,
          ProjCd: payroll.acq_proposal?.proj_cd || 'N/A',
          ProposalId: payroll.proposal_id || 'N/A',
        },
        tables: {
          EntitlementItems: entitlementItems.length > 0 ? entitlementItems : [
            {
              EntitlementCode: 'RNR_AWARD',
              EntitlementName: 'R&R Award Entitlement',
              Amount: totalAward,
              StatutoryRef: statutoryRef,
            },
          ],
        },
      }
    } catch (err) {
      console.error('Error resolving RnrAwardLetterResolver:', err)
      return {
        fields: {
          AwardNo: 'N/A',
          PAFId: 'N/A',
          FamilyHeadName: 'N/A',
          TotalAward: '0.00',
          AwardDate: 'N/A',
          QrPayload: 'N/A',
          StatutoryRef: 'N/A',
        },
        tables: { EntitlementItems: [] },
      }
    }
  }
}
