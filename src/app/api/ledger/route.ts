// GET /api/ledger — list Form-D ledger entries from M8 disbursement.form_d_ledger (paginated)
// POST /api/ledger — add a new ledger entry (legacy compat; spec §3.2.4)
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { appendLedgerEntryUseCase } from '@/infrastructure/di/Container'
import { disbursementRepository } from '@/infrastructure/di/modules/disbursement.di'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

/** Read from M8's disbursement.form_d_ledger (hash-chained, append-only, paginated). */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response
    const { searchParams } = new URL(req.url)
    const proposalId = searchParams.get('proposal_id') ?? undefined
    const limit = Math.min(
      Math.max(1, Number(searchParams.get('limit') || disbursementConfig.limits.defaultPageSize)),
      disbursementConfig.limits.maxPageSize,
    )
    const offset = Math.max(0, Number(searchParams.get('offset') || 0))

    const [entries, total] = await Promise.all([
      disbursementRepository.findFormDLedgerEntries(proposalId, limit, offset),
      disbursementRepository.countFormDLedgerEntries(proposalId),
    ])

    // Map DTO to the shape the PaymentLedgerView UI expects
    const mapped = entries.map((e) => ({
      id: e.id,
      plot_id: e.plot_id ?? '',
      plot_number: e.plot_number ?? undefined,
      mouza: undefined as string | undefined,
      amount_land: String(e.amount_land ?? '0'),
      amount_rnr: String(e.amount_rnr ?? '0'),
      payee_type: e.payee_type,
      payee_name: e.payee_name ?? '—',
      rtgs_utr_reference: e.rtgs_utr_reference ?? null,
      row_hash: e.row_hash ?? null,
      previous_hash: e.previous_hash ?? null,
      state: e.state,
      paid_at: typeof e.paid_at === 'string' ? e.paid_at : e.paid_at?.toISOString?.() ?? '',
      isImmutable: e.row_hash !== null && e.row_hash !== undefined,
    }))

    return ok({ data: mapped, total, limit, offset })
  } catch (e) {
    return serverError('Failed to load ledger', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.create')
    if (!auth.success) return auth.response
    const body = await readJson<{
      project_id?: string
      plot_id?: string
      amount_land?: string
      amount_rnr?: string
      payee_name?: string
      rtgs_utr_reference?: string
    }>(req)

    if (!body) {
      return badRequest('Invalid request body')
    }

    const result = await appendLedgerEntryUseCase.execute(body)

    if (result.isFailure) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to append ledger entry', e instanceof Error ? e.message : String(e))
  }
}
