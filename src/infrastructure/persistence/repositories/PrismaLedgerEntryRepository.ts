import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { UserScopeService } from "@/core/authorization/services/UserScopeService";
import { db } from '@/lib/db'
import { ILedgerEntryRepository, FormDLedgerEntryWithPlotAndMouza, form_d_ledger_entry } from '@/modules/ledger/interfaces/ILedgerEntryRepository'

/**
 * Repository over the permanent ledger base table `disbursement.form_d_ledger`
 * (model `form_d_ledger`). The old implementation cast `(db as any).form_d_ledger_entry`,
 * which resolved to nothing at runtime (that name is only a compatibility VIEW
 * in the database, not a Prisma delegate) — every ledger append/list crashed.
 *
 * Field mapping (view column -> base column):
 *   project_id  -> proposal_id  (view casts proposal_id::text AS project_id)
 *   plot_id     -> plot_id      (BigInt in base table; use case passes a string)
 *   updt_ts     -> entry_ts     (view derives updt_ts from entry_ts; base has no updt_ts)
 *   entry_by    -> entry_by     (NOT NULL in base; defaults to 'system' when omitted)
 *   paid_at     -> paid_at      (NOT NULL; defaults to now() when omitted)
 */
export class PrismaLedgerEntryRepository implements ILedgerEntryRepository {
  async findManyOrderedByPaidAtDesc(): Promise<FormDLedgerEntryWithPlotAndMouza[]> {
    const rows = await db.form_d_ledger.findMany({
      orderBy: { paid_at: 'desc' },
    })
    return rows.map(mapBaseToView)
  }

  async findLastEntryByProject(project_id: string): Promise<form_d_ledger_entry | null> {
    const row = await db.form_d_ledger.findFirst({
      where: { proposal_id: project_id },
      orderBy: { paid_at: 'desc' },
    })
    return row ? mapBaseToView(row) : null
  }

  async create(data: Omit<form_d_ledger_entry, 'id' | 'paid_at' | 'entry_ts' | 'updt_ts' | 'del_ts' | 'entry_by' | 'updt_by'>): Promise<form_d_ledger_entry> {
    const row = await db.form_d_ledger.create({
      data: {
        id: randomUUID(),
        proposal_id: data.project_id,
        plot_id: data.plot_id != null && data.plot_id !== '' ? BigInt(data.plot_id) : null,
        amount_land: toDecimal(data.amount_land),
        amount_rnr: toDecimal(data.amount_rnr),
        payee_type: (data.payee_type as string) ?? 'individual',
        payee_name: data.payee_name ?? null,
        rtgs_utr_reference: data.rtgs_utr_reference ?? null,
        row_hash: data.row_hash ?? null,
        previous_hash: data.previous_hash ?? null,
        state: (data.state as string) ?? 'executed',
        entry_by: 'system',
        paid_at: new Date(),
      },
    })
    return mapBaseToView(row)
  }
}

function toDecimal(value: unknown): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value
  if (value == null) return new Prisma.Decimal(0)
  return new Prisma.Decimal(value.toString())
}

function mapBaseToView(row: {
  id: string
  proposal_id: string
  plot_id: bigint | null
  amount_land: Prisma.Decimal
  amount_rnr: Prisma.Decimal
  payee_type: string
  payee_name: string | null
  rtgs_utr_reference: string | null
  row_hash: string | null
  previous_hash: string | null
  paid_at: Date
  state: string
  entry_ts: Date | null
  entry_by: string
}): form_d_ledger_entry {
  return {
    id: row.id,
    project_id: row.proposal_id,
    plot_id: row.plot_id != null ? row.plot_id.toString() : '',
    amount_land: row.amount_land,
    amount_rnr: row.amount_rnr,
    payee_type: row.payee_type,
    payee_name: row.payee_name ?? '',
    rtgs_utr_reference: row.rtgs_utr_reference,
    row_hash: row.row_hash,
    previous_hash: row.previous_hash,
    paid_at: row.paid_at,
    state: row.state,
    entry_ts: row.entry_ts ?? row.paid_at,
    updt_ts: row.entry_ts ?? row.paid_at,
    del_ts: null,
    entry_by: row.entry_by,
    updt_by: null,
  }
}
