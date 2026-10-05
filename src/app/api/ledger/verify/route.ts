// GET /api/ledger/verify — verify the hash chain integrity of disbursement.form_d_ledger
import { ok, serverError } from '../../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { disbursementRepository } from '@/infrastructure/di/modules/disbursement.di'

export async function GET() {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const result = await disbursementRepository.verifyLedgerChain()
    return ok(result)
  } catch (e) {
    return serverError('Failed to verify ledger chain', e instanceof Error ? e.message : String(e))
  }
}
