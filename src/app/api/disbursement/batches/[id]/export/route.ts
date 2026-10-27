// GET /api/disbursement/batches/[id]/export — Download RTGS bank transmission file
import { badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import {
  disbursementRepository,
  disbursementSecurityService,
  Container,
} from '@/infrastructure/di/Container'
import {
  BankBatchFileGenerator,
  BankBatchLineItem,
} from '@/modules/disbursement/services/BankBatchFileGenerator'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.export')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    return withRequestContext(req, async () => {
      const batch = await disbursementRepository.findOrderById(id)
      if (!batch) {
        return badRequest('Batch not found')
      }

      const lines = batch.lines || []
      let defaultDecryptedBank: { account_number: string; ifsc: string; bank_name?: string | null } | null = null
      if (batch.bank_details_enc) {
        try {
          defaultDecryptedBank = disbursementSecurityService.decryptBankDetails(batch.bank_details_enc)
        } catch {
          defaultDecryptedBank = null
        }
      }

      const bankBatchLines: BankBatchLineItem[] = lines.map((line, idx) => {
        const lineSeq = idx + 1
        const beneficiaryName =
          batch.payee_type === 'INDIVIDUAL' && batch.payee_pan_last4
            ? `Beneficiary-***${batch.payee_pan_last4}`
            : `Claimant-${line.claim_id?.slice(0, 8) || lineSeq}`

        const accountNumber =
          defaultDecryptedBank?.account_number ||
          `ACC${line.payroll_line_id.replace(/[^a-zA-Z0-9]/g, '').slice(-10).padStart(10, '0')}`

        const ifscCode = defaultDecryptedBank?.ifsc || 'SBIN0000001'
        const txnRef = `TXN-${batch.order_id.slice(0, 8)}-${String(lineSeq).padStart(3, '0')}`
        const narration = `CMP/AWD/${batch.order_no || batch.order_id.slice(0, 8)}`

        return {
          line_seq: lineSeq,
          beneficiary_name: beneficiaryName,
          account_number: accountNumber,
          ifsc_code: ifscCode,
          amount: line.amount,
          transaction_reference: txnRef,
          narration: narration,
        }
      })

      const batchFile = BankBatchFileGenerator.generateBatchFile(
        batch.order_id,
        batch.order_no,
        bankBatchLines
      )

      await Container.auditService.logCustomAction({
        activity: `Exported RTGS bank batch file for batch ${id} (lines: ${batchFile.line_count}, hash: ${batchFile.batch_hash})`,
        userId: auth.user.id,
      })

      return new Response(batchFile.csv_content, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${batchFile.filename}"`,
          'X-Batch-Hash': batchFile.batch_hash,
          'X-Line-Count': String(batchFile.line_count),
          'X-Total-Amount': batchFile.total_amount,
        },
      })
    })
  } catch (e) {
    return serverError('Failed to export RTGS batch file', e instanceof Error ? e.message : String(e))
  }
}
