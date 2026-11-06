/**
 * Prisma Implementation for Disbursement & Permanent Ledger Repository.
 *
 * Implements IDisbursementRepository using Prisma client and PostgreSQL procedures.
 * Adheres to Clean Architecture, service-layer.md, and database.md.
 */

import { db } from '@/lib/db'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
  DisbursementOrderLineDTO,
  ConvergenceCheckResult,
  PaymentRecordResult,
  TribunalTransformResult,
  ExhaustMonetaryResult,
  AppendLedgerEntryDTO,
  AppendLedgerResult,
  FormDLedgerRecordDTO,
  CreateFormDRecordDTO,
  AnnuityScheduleDTO,
  AnnuityInstallmentDTO,
  CreateAnnuityScheduleDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { randomUUID } from 'crypto'
import {
  disbursementConfig,
  VALID_ORDER_TRANSITIONS,
  DisbursementOrderStatus,
} from '@/core/config/disbursement.config'
import { Audit } from '@/core/audit/services/AuditService'
import type { TxClient } from '@/core/database/ITransactionManager'

export class PrismaDisbursementRepository implements IDisbursementRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findOrderById(orderId: string, tx?: TxClient): Promise<DisbursementOrderDTO | null> {
    try {
      const client = this.getDb(tx)
      const orders = await client.$queryRaw<any[]>`
        SELECT o.*,
          COALESCE(
            json_agg(
              json_build_object(
                'line_id', l.line_id,
                'order_id', l.order_id,
                'source_module', l.source_module,
                'payroll_id', l.payroll_id,
                'payroll_line_id', l.payroll_line_id,
                'share_reg_id', l.share_reg_id,
                'claim_id', l.claim_id,
                'paf_id', l.paf_id,
                'covers_land', l.covers_land,
                'plots', l.plots,
                'monetary_in_lieu', l.monetary_in_lieu,
                'amount', l.amount,
                'ledger_entry_id', l.ledger_entry_id
              )
            ) FILTER (WHERE l.line_id IS NOT NULL),
            '[]'
          ) as lines
        FROM disbursement.order o
        LEFT JOIN disbursement.order_line l ON l.order_id = o.order_id
        WHERE o.order_id = ${orderId}::uuid
        GROUP BY o.order_id;
      `

      if (!orders || orders.length === 0) return null

      const row = orders[0]
      return {
        order_id: String(row.order_id),
        order_no: row.order_no ? String(row.order_no) : null,
        proposal_id: String(row.proposal_id),
        order_type: String(row.order_type),
        payee_type: String(row.payee_type),
        payee_citizen: row.payee_citizen ? String(row.payee_citizen) : null,
        owner_id: row.owner_id ? String(row.owner_id) : null,
        payee_pan_hash: row.payee_pan_hash ? String(row.payee_pan_hash) : null,
        payee_pan_last4: row.payee_pan_last4 ? String(row.payee_pan_last4) : null,
        court_id: row.court_id ? String(row.court_id) : null,
        bank_details_enc: row.bank_details_enc
          ? (Buffer.isBuffer(row.bank_details_enc) ? row.bank_details_enc.toString('utf8') : String(row.bank_details_enc))
          : null,
        total_amount: row.total_amount != null ? String(row.total_amount) : '0',
        amount_land: row.amount_land != null ? String(row.amount_land) : '0',
        amount_rnr: row.amount_rnr != null ? String(row.amount_rnr) : '0',
        status: String(row.status),
        rtgs_urn: row.rtgs_urn ? String(row.rtgs_urn) : null,
        rtgs_status: row.rtgs_status ? String(row.rtgs_status) : null,
        rtgs_ack_file_id: row.rtgs_ack_file_id ? String(row.rtgs_ack_file_id) : null,
        approved_by: row.approved_by ? String(row.approved_by) : null,
        approved_ts: row.approved_ts != null ? Number(row.approved_ts) : null,
        executed_by: row.executed_by ? String(row.executed_by) : null,
        executed_ts: row.executed_ts != null ? Number(row.executed_ts) : null,
        reconciled_ts: row.reconciled_ts != null ? Number(row.reconciled_ts) : null,
        entry_by: String(row.entry_by),
        entry_ts: Number(row.entry_ts),
        lines: Array.isArray(row.lines) ? row.lines : [],
      }
    } catch {
      return null
    }
  }

  async findOrdersByProposal(proposalId: string, status?: string): Promise<DisbursementOrderDTO[]> {
    try {
      let query = status
        ? db.$queryRaw<any[]>`
            SELECT * FROM disbursement.order
            WHERE proposal_id = ${proposalId}::uuid AND status = ${status}
            ORDER BY entry_ts DESC
            LIMIT ${disbursementConfig.limits.maxPageSize};
          `
        : db.$queryRaw<any[]>`
            SELECT * FROM disbursement.order
            WHERE proposal_id = ${proposalId}::uuid
            ORDER BY entry_ts DESC
            LIMIT ${disbursementConfig.limits.maxPageSize};
          `

      const rows = await query
      return rows.map((row) => ({
        order_id: String(row.order_id),
        order_no: row.order_no ? String(row.order_no) : null,
        proposal_id: String(row.proposal_id),
        order_type: String(row.order_type),
        payee_type: String(row.payee_type),
        payee_citizen: row.payee_citizen ? String(row.payee_citizen) : null,
        owner_id: row.owner_id ? String(row.owner_id) : null,
        payee_pan_hash: row.payee_pan_hash ? String(row.payee_pan_hash) : null,
        payee_pan_last4: row.payee_pan_last4 ? String(row.payee_pan_last4) : null,
        court_id: row.court_id ? String(row.court_id) : null,
        bank_details_enc: row.bank_details_enc
          ? (Buffer.isBuffer(row.bank_details_enc) ? row.bank_details_enc.toString('utf8') : String(row.bank_details_enc))
          : null,
        total_amount: row.total_amount != null ? String(row.total_amount) : '0',
        amount_land: row.amount_land != null ? String(row.amount_land) : '0',
        amount_rnr: row.amount_rnr != null ? String(row.amount_rnr) : '0',
        status: String(row.status),
        rtgs_urn: row.rtgs_urn ? String(row.rtgs_urn) : null,
        rtgs_status: row.rtgs_status ? String(row.rtgs_status) : null,
        rtgs_ack_file_id: row.rtgs_ack_file_id ? String(row.rtgs_ack_file_id) : null,
        approved_by: row.approved_by ? String(row.approved_by) : null,
        approved_ts: row.approved_ts != null ? Number(row.approved_ts) : null,
        executed_by: row.executed_by ? String(row.executed_by) : null,
        executed_ts: row.executed_ts != null ? Number(row.executed_ts) : null,
        reconciled_ts: row.reconciled_ts != null ? Number(row.reconciled_ts) : null,
        entry_by: String(row.entry_by),
        entry_ts: Number(row.entry_ts),
      }))
    } catch {
      return []
    }
  }

  async createOrder(data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>, tx?: TxClient): Promise<DisbursementOrderDTO> {
    const client = this.getDb(tx)
    const orderId = randomUUID()
    const nowEpoch = Math.floor(Date.now() / 1000)

    let orderNo = data.order_no
    if (!orderNo) {
      try {
        const seqResult = await client.$queryRaw<Array<{ allocate_order_no: string }>>`
          SELECT disbursement.allocate_order_no(${data.proposal_id}::text);
        `
        if (seqResult && seqResult.length > 0) {
          orderNo = seqResult[0].allocate_order_no
        }
      } catch {
        orderNo = `${disbursementConfig.formatting.orderNoPrefix}/${data.proposal_id.slice(0, 8)}/${Date.now().toString().slice(-4)}`
      }
    }

    await client.$queryRaw`
      INSERT INTO disbursement.order (
        order_id, order_no, proposal_id, order_type, payee_type,
        payee_citizen, owner_id, payee_pan_hash, payee_pan_last4, court_id,
        total_amount, amount_land, amount_rnr, status, entry_by, entry_ts
      ) VALUES (
        ${orderId}::uuid,
        ${orderNo},
        ${data.proposal_id}::uuid,
        ${data.order_type},
        ${data.payee_type},
        ${data.payee_citizen ? `${data.payee_citizen}::uuid` : null},
        ${data.owner_id ? `${data.owner_id}::uuid` : null},
        ${data.payee_pan_hash || null},
        ${data.payee_pan_last4 || null},
        ${data.court_id ? `${data.court_id}::uuid` : null},
        ${Number(data.total_amount)},
        ${Number(data.amount_land || 0)},
        ${Number(data.amount_rnr || 0)},
        ${data.status || disbursementConfig.orderStatuses.DRAFT},
        ${data.entry_by},
        ${nowEpoch}
      );
    `

    return {
      order_id: orderId,
      order_no: orderNo,
      ...data,
      entry_ts: nowEpoch,
    }
  }

  async addOrderLines(
    orderId: string,
    lines: Omit<DisbursementOrderLineDTO, 'line_id' | 'order_id'>[],
    tx?: TxClient
  ): Promise<DisbursementOrderLineDTO[]> {
    if (lines.length === 0) return []
    const client = this.getDb(tx)

    // Generate IDs upfront
    const rows = lines.map((line) => ({
      line_id: randomUUID(),
      order_id: orderId,
      source_module: line.source_module,
      payroll_id: line.payroll_id,
      payroll_line_id: line.payroll_line_id,
      share_reg_id: line.share_reg_id ?? null,
      claim_id: line.claim_id ?? null,
      paf_id: line.paf_id ?? null,
      covers_land: line.covers_land,
      plots: line.plots ? JSON.stringify(line.plots) : null,
      monetary_in_lieu: line.monetary_in_lieu ?? false,
      amount: Number(line.amount),
    }))

    if (tx) {
      for (const r of rows) {
        await client.$queryRaw`
          INSERT INTO disbursement.order_line (
            line_id, order_id, source_module, payroll_id, payroll_line_id,
            share_reg_id, claim_id, paf_id, covers_land, plots, monetary_in_lieu, amount
          ) VALUES (
            ${r.line_id}::text, ${r.order_id}::uuid,
            ${r.source_module}, ${r.payroll_id}, ${r.payroll_line_id},
            ${r.share_reg_id}, ${r.claim_id}, ${r.paf_id},
            ${r.covers_land}, ${r.plots}::jsonb, ${r.monetary_in_lieu}, ${r.amount}
          )
        `
      }
    } else {
      await db.$transaction(
        rows.map((r) =>
          db.$queryRaw`
            INSERT INTO disbursement.order_line (
              line_id, order_id, source_module, payroll_id, payroll_line_id,
              share_reg_id, claim_id, paf_id, covers_land, plots, monetary_in_lieu, amount
            ) VALUES (
              ${r.line_id}::text, ${r.order_id}::uuid,
              ${r.source_module}, ${r.payroll_id}, ${r.payroll_line_id},
              ${r.share_reg_id}, ${r.claim_id}, ${r.paf_id},
              ${r.covers_land}, ${r.plots}::jsonb, ${r.monetary_in_lieu}, ${r.amount}
            )
          `
        )
      )
    }

    return rows.map((r) => ({
      line_id: r.line_id,
      order_id: r.order_id,
      source_module: r.source_module,
      payroll_id: r.payroll_id,
      payroll_line_id: r.payroll_line_id,
      share_reg_id: r.share_reg_id,
      claim_id: r.claim_id,
      paf_id: r.paf_id,
      covers_land: r.covers_land,
      plots: r.plots ? JSON.parse(r.plots) : null,
      amount: r.amount,
    }))
  }

  async updateOrderStatus(
    orderId: string,
    status: string,
    metadata?: Record<string, unknown>,
    tx?: TxClient
  ): Promise<boolean> {
    const client = this.getDb(tx)
    const nowEpoch = Math.floor(Date.now() / 1000)

    try {
      const existing = await this.findOrderById(orderId, tx)
      if (!existing) return false

      const allowedTransitions = VALID_ORDER_TRANSITIONS[existing.status as DisbursementOrderStatus]
      if (
        allowedTransitions &&
        !allowedTransitions.includes(status as DisbursementOrderStatus) &&
        existing.status !== status
      ) {
        return false
      }

      const rtgsStatus = metadata?.rtgs_status ? String(metadata.rtgs_status) : null
      const rtgsAckFileId = metadata?.rtgs_ack_file_id ? String(metadata.rtgs_ack_file_id) : null
      const actor = metadata?.actor ? String(metadata.actor) : null

      if (rtgsStatus || rtgsAckFileId || actor) {
        await client.$queryRaw`
          UPDATE disbursement.order
          SET status = ${status},
              rtgs_status = COALESCE(${rtgsStatus}, rtgs_status),
              rtgs_ack_file_id = COALESCE(${rtgsAckFileId}, rtgs_ack_file_id),
              updt_by = COALESCE(${actor}, updt_by),
              updt_ts = ${nowEpoch}
          WHERE order_id = ${orderId}::uuid;
        `
      } else {
        await client.$queryRaw`
          UPDATE disbursement.order
          SET status = ${status}, updt_ts = ${nowEpoch}
          WHERE order_id = ${orderId}::uuid;
        `
      }
      return true
    } catch {
      return false
    }
  }

  async approveOrder(orderId: string, approver: string, remarks?: string): Promise<DisbursementOrderDTO> {
    const nowEpoch = Math.floor(Date.now() / 1000)

    const existing = await this.findOrderById(orderId)
    if (!existing) {
      throw new Error('Order not found')
    }

    const allowedTransitions = VALID_ORDER_TRANSITIONS[existing.status as DisbursementOrderStatus]
    if (
      !allowedTransitions ||
      !allowedTransitions.includes(disbursementConfig.orderStatuses.FINANCE_APPROVED)
    ) {
      throw new Error(`Cannot approve order from status ${existing.status}`)
    }

    await db.$queryRaw`
      UPDATE disbursement.order
      SET status = ${disbursementConfig.orderStatuses.FINANCE_APPROVED},
          approved_by = ${approver},
          approved_ts = ${nowEpoch},
          updt_by = ${approver},
          updt_ts = ${nowEpoch}
      WHERE order_id = ${orderId}::uuid;
    `

    const updated = await this.findOrderById(orderId)
    if (!updated) {
      throw new Error('Failed to retrieve approved order')
    }
    return updated
  }

  async checkConvergence(orderId: string): Promise<ConvergenceCheckResult> {
    try {
      const results = await db.$queryRaw<any[]>`
        SELECT * FROM disbursement.check_convergence(${orderId}::uuid);
      `
      if (results && results.length > 0) {
        const r = results[0]
        return {
          can_proceed: Boolean(r.can_proceed),
          order_type: String(r.order_type),
          payee_pan: r.payee_pan ? String(r.payee_pan) : null,
          lines_total: Number(r.lines_total || 0),
          lines_passing: Number(r.lines_passing || 0),
          failures: Array.isArray(r.failures) ? r.failures : [],
          needs_tribunal: Boolean(r.needs_tribunal),
          tribunal_lines: Number(r.tribunal_lines || 0),
        }
      }
    } catch (e: any) {
      // Fallback if DB function not yet applied
      return {
        can_proceed: false,
        order_type: 'UNKNOWN',
        payee_pan: null,
        lines_total: 0,
        lines_passing: 0,
        failures: [`CONVERGENCE_PROCEDURE_UNAVAILABLE: ${e?.message || 'Run M38 migration'}`],
        needs_tribunal: false,
        tribunal_lines: 0,
      }
    }

    return {
      can_proceed: false,
      order_type: 'UNKNOWN',
      payee_pan: null,
      lines_total: 0,
      lines_passing: 0,
      failures: ['NO_CONVERGENCE_RECORD_RETURNED'],
      needs_tribunal: false,
      tribunal_lines: 0,
    }
  }

  async recordPayment(
    orderId: string,
    rtgsUrn: string,
    actor: string,
    rtgsAckFileId?: string | null,
    tx?: TxClient
  ): Promise<PaymentRecordResult> {
    const client = this.getDb(tx)
    const nowEpoch = Math.floor(Date.now() / 1000)

    // 1. Update order status to EXECUTED
    await client.$queryRaw`
      UPDATE disbursement.order
      SET status = ${disbursementConfig.orderStatuses.EXECUTED},
          rtgs_urn = ${rtgsUrn},
          rtgs_status = ${disbursementConfig.rtgsStatuses.CONFIRMED},
          rtgs_ack_file_id = ${rtgsAckFileId || null},
          executed_by = ${actor},
          executed_ts = ${nowEpoch},
          updt_by = ${actor},
          updt_ts = ${nowEpoch}
      WHERE order_id = ${orderId}::uuid;
    `

    // 2. Fetch order and lines to append to Form-D ledger
    const order = await this.findOrderById(orderId, tx)
    let createdCount = 0

    if (order && order.lines && order.lines.length > 0) {
      for (const line of order.lines) {
        // Resolve rate_snapshot from upstream payroll lines if available
        let rateSnapshot: Record<string, unknown> | null = null
        try {
          if (line.source_module.includes('compensation')) {
            const compLines = await client.$queryRaw<any[]>`
              SELECT rate_snapshot FROM payroll.compensation_payroll_line
              WHERE id = ${line.payroll_line_id}
              LIMIT 1;
            `
            if (compLines && compLines.length > 0 && compLines[0].rate_snapshot) {
              rateSnapshot =
                typeof compLines[0].rate_snapshot === 'string'
                  ? JSON.parse(compLines[0].rate_snapshot)
                  : compLines[0].rate_snapshot
            }
          } else if (line.source_module.includes('rnr')) {
            const rnrLines = await client.$queryRaw<any[]>`
              SELECT rate_snapshot FROM rnr.payroll_line
              WHERE id = ${line.payroll_line_id}
              LIMIT 1;
            `
            if (rnrLines && rnrLines.length > 0 && rnrLines[0].rate_snapshot) {
              rateSnapshot =
                typeof rnrLines[0].rate_snapshot === 'string'
                  ? JSON.parse(rnrLines[0].rate_snapshot)
                  : rnrLines[0].rate_snapshot
            }
          }
        } catch {
          rateSnapshot = null
        }

        const appendRes = await this.appendLedgerEntry({
          order_id: orderId,
          payroll_line_id: line.payroll_line_id,
          idempotency_key: line.payroll_line_id,
          payee_type: order.payee_type,
          payee_pan_hash: order.payee_pan_hash,
          payee_name: order.payee_pan_last4 ? `PAN-***${order.payee_pan_last4}` : 'Payee',
          amount_land: line.source_module.includes('compensation') ? line.amount : 0,
          amount_rnr: line.source_module.includes('rnr') ? line.amount : 0,
          rtgs_urn: rtgsUrn,
          rate_snapshot: rateSnapshot,
          entry_by: actor,
        }, tx)

        if (!appendRes.success && !appendRes.already_paid) {
          throw new Error(`Failed to append Form-D ledger entry for line ${line.payroll_line_id}`)
        }

        if (appendRes.success) {
          createdCount++
          // link line to ledger entry
          if (appendRes.entry_id) {
            await client.$queryRaw`
              UPDATE disbursement.order_line
              SET ledger_entry_id = ${appendRes.entry_id}
              WHERE line_id = ${line.line_id};
            `
          }
        }
      }
    }

    return {
      success: true,
      order_id: orderId,
      status: disbursementConfig.orderStatuses.EXECUTED,
      rtgs_urn: rtgsUrn,
      ledger_entries_created: createdCount,
    }
  }

  async transformToTribunal(orderId: string, courtId: string, reason: string, actor: string): Promise<TribunalTransformResult> {
    const order = await this.findOrderById(orderId)
    const prevType = order?.order_type || 'LAND'
    const nowEpoch = Math.floor(Date.now() / 1000)

    await db.$queryRaw`
      UPDATE disbursement.order
      SET order_type = ${disbursementConfig.orderTypes.TRIBUNAL},
          payee_type = ${disbursementConfig.payeeTypes.TRIBUNAL},
          court_id = ${courtId}::uuid,
          bank_details_enc = NULL,
          status = ${disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED},
          updt_by = ${actor},
          updt_ts = ${nowEpoch}
      WHERE order_id = ${orderId}::uuid;
    `

    // Finding C.2: Update claim state to 'TribunalDeposited' (DO NOT unfreeze possession here!)
    // Observability: $executeRaw returns affected row count so missing claim
    // records (0 rows) and real failures are warn-logged with claim_id context
    // for reconciliation, without failing the whole tribunal transformation.
    const skippedClaimIds: string[] = []
    if (order && order.lines && order.lines.length > 0) {
      for (const line of order.lines) {
        if (line.claim_id) {
          try {
            const affected = await db.$executeRaw`
              UPDATE claims.form_i_claim
              SET state = 'TribunalDeposited', updt_ts = now(), updt_by = ${actor}
              WHERE id = ${line.claim_id};
            `
            if (Number(affected) === 0) {
              skippedClaimIds.push(line.claim_id)
              console.warn(
                '[PrismaDisbursementRepository] transformToTribunal: claim update skipped (0 rows, possible missing record)',
                { orderId, courtId, claim_id: line.claim_id, actor }
              )
            }
          } catch (err) {
            skippedClaimIds.push(line.claim_id)
            console.warn('[PrismaDisbursementRepository] transformToTribunal: claim update failed', {
              orderId,
              courtId,
              claim_id: line.claim_id,
              actor,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        }
      }
      if (skippedClaimIds.length > 0) {
        console.warn(
          '[PrismaDisbursementRepository] transformToTribunal: claim reconciliation needed (some claim states not updated)',
          {
            orderId,
            courtId,
            actor,
            skipped_count: skippedClaimIds.length,
            skipped_claim_ids: skippedClaimIds,
          }
        )
        Audit.logCustomAction({
          activity: `TRIBUNAL_CLAIM_UPDATE_SKIPPED: Order ${orderId} transformed to tribunal, but ${skippedClaimIds.length} claim record(s) were not updated: [${skippedClaimIds.join(', ')}]`,
          userId: String(actor),
        }).catch((err) => {
          console.warn('[PrismaDisbursementRepository] Failed to audit-log skipped claim updates:', err)
        })
      }
    }

    return {
      success: true,
      order_id: orderId,
      court_id: courtId,
      previous_type: prevType,
      skipped_claim_ids: skippedClaimIds,
    }
  }

  async clearTribunalPossessionFreeze(orderId: string, actor: string, tx?: TxClient): Promise<void> {
    const client = this.getDb(tx)
    const order = await this.findOrderById(orderId, tx)
    if (!order) return
    const nowEpoch = Math.floor(Date.now() / 1000)

    const plotIds: string[] = []
    const claimIds: string[] = []
    if (order.lines) {
      for (const l of order.lines) {
        if (l.claim_id) claimIds.push(l.claim_id)
        if (l.plots && Array.isArray(l.plots)) {
          for (const p of l.plots) {
            if (p.schedule_id) plotIds.push(String(p.schedule_id))
            if (p.plot_no) plotIds.push(String(p.plot_no))
          }
        }
      }
    }

    try {
      await client.$queryRaw`
        UPDATE disbursement.workflow_freeze
        SET status = 'CLEARED',
            cleared_ts = ${nowEpoch},
            cleared_reason = ${`Tribunal deposit executed for order ${orderId} by ${actor}`}
        WHERE status = 'ACTIVE'
          AND (
            (entity_type = 'order' AND entity_id = ${orderId})
            OR (entity_type = 'proposal' AND entity_id = ${order.proposal_id})
            OR (entity_id = ANY(${[orderId, order.proposal_id, ...plotIds, ...claimIds]}::text[]))
            OR (freeze_type = 'POSSESSION_FROZEN' AND entity_id = ANY(${[orderId, order.proposal_id, ...plotIds, ...claimIds]}::text[]))
          );
      `
    } catch {
      // Fallback
    }
  }

  async exhaustForMonetary(
    shareRegId: string,
    payrollLineId: string,
    payeePanHash: string,
    actor: string,
    tx?: TxClient
  ): Promise<ExhaustMonetaryResult> {
    const client = this.getDb(tx)
    try {
      const results = await client.$queryRaw<any[]>`
        SELECT * FROM disbursement.exhaust_for_monetary(
          ${shareRegId},
          ${payrollLineId},
          ${payeePanHash},
          ${actor}
        );
      `
      if (results && results.length > 0) {
        return {
          success: Boolean(results[0].success),
          entry_id: results[0].entry_id ? String(results[0].entry_id) : null,
          already_burned: Boolean(results[0].already_burned),
        }
      }
    } catch {
      // Fallback
    }

    return {
      success: false,
      entry_id: null,
      already_burned: false,
    }
  }

  async appendLedgerEntry(data: AppendLedgerEntryDTO, tx?: TxClient): Promise<AppendLedgerResult> {
    const client = this.getDb(tx)
    try {
      const snapshotJson = data.rate_snapshot ? JSON.stringify(data.rate_snapshot) : null
      const results = await client.$queryRaw<any[]>`
        SELECT * FROM disbursement.append_ledger_entry(
          ${data.order_id}::uuid,
          ${data.payroll_line_id},
          ${data.idempotency_key},
          ${data.payee_type},
          ${data.payee_pan_hash || null},
          ${data.payee_name},
          ${Number(data.amount_land || 0)},
          ${Number(data.amount_rnr || 0)},
          ${data.rtgs_urn || null},
          ${snapshotJson}::jsonb,
          ${data.entry_by}
        );
      `
      if (results && results.length > 0) {
        return {
          success: Boolean(results[0].success),
          entry_id: results[0].entry_id ? String(results[0].entry_id) : null,
          already_paid: Boolean(results[0].already_paid),
        }
      }
    } catch {
      // Fallback if procedure unavailable
    }

    return {
      success: false,
      entry_id: null,
      already_paid: false,
    }
  }

  async findFormDLedgerEntries(proposalId?: string, limit = 20, offset = 0): Promise<FormDLedgerRecordDTO[]> {
    try {
      // JOIN with master.land_plot to get plot_number (M40 fix)
      const rows = proposalId
        ? await db.$queryRaw<any[]>`
            SELECT fdl.*, lp.plot_number
            FROM disbursement.form_d_ledger fdl
            LEFT JOIN master.land_plot lp ON lp.plot_id = fdl.plot_id
            WHERE fdl.proposal_id = ${proposalId}::uuid
            ORDER BY fdl.paid_at DESC
            LIMIT ${limit} OFFSET ${offset};
          `
        : await db.$queryRaw<any[]>`
            SELECT fdl.*, lp.plot_number
            FROM disbursement.form_d_ledger fdl
            LEFT JOIN master.land_plot lp ON lp.plot_id = fdl.plot_id
            ORDER BY fdl.paid_at DESC
            LIMIT ${limit} OFFSET ${offset};
          `

      return rows.map((r) => ({
        id: String(r.id),
        order_id: r.order_id ? String(r.order_id) : null,
        proposal_id: String(r.proposal_id),
        plot_id: r.plot_id ? String(r.plot_id) : null,
        plot_number: r.plot_number ? String(r.plot_number) : null,
        payee_type: String(r.payee_type),
        payee_pan_hash: r.payee_pan_hash ? String(r.payee_pan_hash) : null,
        payee_dept_code: r.payee_dept_code ? String(r.payee_dept_code) : null,
        payee_name: r.payee_name ? String(r.payee_name) : null,
        amount_land: r.amount_land != null ? String(r.amount_land) : '0',
        amount_rnr: r.amount_rnr != null ? String(r.amount_rnr) : '0',
        rtgs_utr_reference: r.rtgs_utr_reference ? String(r.rtgs_utr_reference) : null,
        row_hash: r.row_hash ? String(r.row_hash) : null,
        previous_hash: r.previous_hash ? String(r.previous_hash) : null,
        rate_snapshot: r.rate_snapshot || null,
        idempotency_key: r.idempotency_key ? String(r.idempotency_key) : null,
        paid_at: r.paid_at,
        state: String(r.state),
        entry_by: String(r.entry_by),
        entry_ts: r.entry_ts,
      }))
    } catch {
      // Legacy fallback table no longer exists in Prisma schema (removed in M38 migration)
      return []
    }
  }

  async findFormDLedgerByBatchId(batchId: string, tx?: TxClient): Promise<FormDLedgerRecordDTO[]> {
    const client = this.getDb(tx)
    try {
      const rows = await client.$queryRaw<any[]>`
        SELECT fdl.*, lp.plot_number
        FROM disbursement.form_d_ledger fdl
        LEFT JOIN master.land_plot lp ON lp.plot_id = fdl.plot_id
        WHERE fdl.order_id = ${batchId}::uuid
        ORDER BY fdl.paid_at ASC;
      `
      return rows.map((r) => ({
        id: String(r.id),
        order_id: r.order_id ? String(r.order_id) : null,
        proposal_id: String(r.proposal_id),
        plot_id: r.plot_id ? String(r.plot_id) : null,
        plot_number: r.plot_number ? String(r.plot_number) : null,
        payee_type: String(r.payee_type),
        payee_pan_hash: r.payee_pan_hash ? String(r.payee_pan_hash) : null,
        payee_dept_code: r.payee_dept_code ? String(r.payee_dept_code) : null,
        payee_name: r.payee_name ? String(r.payee_name) : null,
        amount_land: r.amount_land != null ? String(r.amount_land) : '0',
        amount_rnr: r.amount_rnr != null ? String(r.amount_rnr) : '0',
        rtgs_utr_reference: r.rtgs_utr_reference ? String(r.rtgs_utr_reference) : null,
        row_hash: r.row_hash ? String(r.row_hash) : null,
        previous_hash: r.previous_hash ? String(r.previous_hash) : null,
        rate_snapshot: r.rate_snapshot || null,
        idempotency_key: r.idempotency_key ? String(r.idempotency_key) : null,
        paid_at: r.paid_at,
        state: String(r.state),
        entry_by: String(r.entry_by),
        entry_ts: r.entry_ts,
      }))
    } catch {
      return []
    }
  }

  async findFormDLedgerByIdempotencyKey(idempotencyKey: string, tx?: TxClient): Promise<FormDLedgerRecordDTO | null> {
    const client = this.getDb(tx)
    try {
      const rows = await client.$queryRaw<any[]>`
        SELECT fdl.*, lp.plot_number
        FROM disbursement.form_d_ledger fdl
        LEFT JOIN master.land_plot lp ON lp.plot_id = fdl.plot_id
        WHERE fdl.idempotency_key = ${idempotencyKey}
        LIMIT 1;
      `
      if (!rows || rows.length === 0) return null
      const r = rows[0]
      return {
        id: String(r.id),
        order_id: r.order_id ? String(r.order_id) : null,
        proposal_id: String(r.proposal_id),
        plot_id: r.plot_id ? String(r.plot_id) : null,
        plot_number: r.plot_number ? String(r.plot_number) : null,
        payee_type: String(r.payee_type),
        payee_pan_hash: r.payee_pan_hash ? String(r.payee_pan_hash) : null,
        payee_dept_code: r.payee_dept_code ? String(r.payee_dept_code) : null,
        payee_name: r.payee_name ? String(r.payee_name) : null,
        amount_land: r.amount_land != null ? String(r.amount_land) : '0',
        amount_rnr: r.amount_rnr != null ? String(r.amount_rnr) : '0',
        rtgs_utr_reference: r.rtgs_utr_reference ? String(r.rtgs_utr_reference) : null,
        row_hash: r.row_hash ? String(r.row_hash) : null,
        previous_hash: r.previous_hash ? String(r.previous_hash) : null,
        rate_snapshot: r.rate_snapshot || null,
        idempotency_key: r.idempotency_key ? String(r.idempotency_key) : null,
        paid_at: r.paid_at,
        state: String(r.state),
        entry_by: String(r.entry_by),
        entry_ts: r.entry_ts,
      }
    } catch {
      return null
    }
  }

  async createFormDLedgerRecord(data: CreateFormDRecordDTO, tx?: TxClient): Promise<FormDLedgerRecordDTO> {
    const client = this.getDb(tx)
    const existing = await this.findFormDLedgerByIdempotencyKey(data.idempotency_key, tx)
    if (existing) {
      return existing
    }

    const id = data.id || randomUUID()
    const now = new Date()

    await client.$queryRaw`
      INSERT INTO disbursement.form_d_ledger (
        id, order_id, proposal_id, plot_id, payee_type, payee_pan_hash,
        payee_name, amount_land, amount_rnr, idempotency_key, paid_at,
        state, entry_by, entry_ts
      ) VALUES (
        ${id},
        ${data.order_id}::uuid,
        ${data.proposal_id}::uuid,
        ${data.plot_id ? BigInt(data.plot_id) : null},
        ${data.payee_type},
        ${data.payee_pan_hash || null},
        ${data.payee_name || 'Payee'},
        ${Number(data.amount_land || 0)},
        ${Number(data.amount_rnr || 0)},
        ${data.idempotency_key},
        ${now},
        ${data.state || 'RELEASED'},
        ${data.entry_by},
        ${now}
      );
    `

    if (data.line_id) {
      try {
        await client.$queryRaw`
          UPDATE disbursement.order_line
          SET ledger_entry_id = ${id}
          WHERE line_id = ${data.line_id};
        `
      } catch {
        // order_line link optional
      }
    }

    const created = await this.findFormDLedgerByIdempotencyKey(data.idempotency_key, tx)
    if (!created) {
      return {
        id,
        order_id: data.order_id,
        proposal_id: data.proposal_id,
        payee_type: data.payee_type,
        payee_pan_hash: data.payee_pan_hash,
        payee_name: data.payee_name,
        amount_land: data.amount_land,
        amount_rnr: data.amount_rnr,
        idempotency_key: data.idempotency_key,
        paid_at: now,
        state: data.state || 'RELEASED',
        entry_by: data.entry_by,
      }
    }
    return created
  }

  async settleFormDLedgerRecord(entryId: string, utr: string, actor: string, tx?: TxClient): Promise<boolean> {
    const client = this.getDb(tx)
    try {
      await client.$queryRaw`
        UPDATE disbursement.form_d_ledger
        SET state = 'SETTLED',
            rtgs_utr_reference = ${utr}
        WHERE id = ${entryId} OR order_id = ${entryId}::uuid;
      `
      return true
    } catch {
      return false
    }
  }

  async updateClaimPaymentStatus(claimId: string, state: string, actor: string, tx?: TxClient): Promise<boolean> {
    const client = this.getDb(tx)
    try {
      await client.$queryRaw`
        UPDATE claims.form_i_claim
        SET state = ${state},
            status = ${state},
            updt_ts = now(),
            updt_by = ${actor}
        WHERE id = ${claimId};
      `
      return true
    } catch {
      return false
    }
  }

  async countFormDLedgerEntries(proposalId?: string): Promise<number> {
    try {
      const rows = proposalId
        ? await db.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(*)::bigint AS count FROM disbursement.form_d_ledger
            WHERE proposal_id = ${proposalId}::uuid;
          `
        : await db.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(*)::bigint AS count FROM disbursement.form_d_ledger;
          `
      return rows.length > 0 ? Number(rows[0].count) : 0
    } catch {
      // Legacy fallback table no longer exists in Prisma schema (removed in M38 migration)
      return 0
    }
  }

  async verifyLedgerChain(): Promise<import('@/modules/disbursement/interfaces/IDisbursementRepository').ChainVerificationResult> {
    const { createHash } = await import('crypto')
    try {
      // Fetch all entries grouped by proposal — each proposal has its own chain (M40)
      // Safety LIMIT prevents OOM on extremely large ledgers
      const rows = await db.$queryRaw<any[]>`
        SELECT id, order_id, proposal_id, payee_type, payee_pan_hash,
               amount_land, amount_rnr, rtgs_utr_reference,
               row_hash, previous_hash, entry_ts
        FROM disbursement.form_d_ledger
        ORDER BY proposal_id ASC, entry_ts ASC, id ASC
        LIMIT 10000;
      `

      if (rows.length === 0) {
        return { valid: true, total_entries: 0, verified_count: 0, broken_at_entry_id: null, broken_at_index: null }
      }

      let verifiedTotal = 0

      // Verify each proposal's chain independently
      let chainStart = 0
      while (chainStart < rows.length) {
        const currentProposal = rows[chainStart].proposal_id
        // Find the end of this proposal's chain
        let chainEnd = chainStart
        while (chainEnd < rows.length && rows[chainEnd].proposal_id === currentProposal) {
          chainEnd++
        }

        // Verify entries within this proposal's chain
        for (let i = chainStart; i < chainEnd; i++) {
          const r = rows[i]
          const prevHash = i === chainStart ? null : rows[i - 1].row_hash

          const canonical = [
            r.id ?? '',
            r.order_id ? String(r.order_id) : '',
            r.proposal_id ? String(r.proposal_id) : '',
            r.payee_type ?? '',
            r.payee_pan_hash ?? '',
            r.amount_land != null ? String(r.amount_land) : '0',
            r.amount_rnr != null ? String(r.amount_rnr) : '0',
            r.rtgs_utr_reference ?? '',
            prevHash ?? 'GENESIS',
          ].join('|')

          const expectedHash = createHash('sha256').update(canonical).digest('hex')

          if (r.row_hash !== expectedHash) {
            return {
              valid: false,
              total_entries: rows.length,
              verified_count: verifiedTotal,
              broken_at_entry_id: String(r.id),
              broken_at_index: i,
            }
          }
          verifiedTotal++
        }

        chainStart = chainEnd
      }

      return {
        valid: true,
        total_entries: rows.length,
        verified_count: verifiedTotal,
        broken_at_entry_id: null,
        broken_at_index: null,
      }
    } catch {
      return {
        valid: false,
        total_entries: 0,
        verified_count: 0,
        broken_at_entry_id: null,
        broken_at_index: null,
      }
    }
  }

  // ── Annuity Subsystem (H.1) ────────────────────────────────────────────────

  async createAnnuitySchedule(data: CreateAnnuityScheduleDTO): Promise<AnnuityScheduleDTO> {
    const scheduleId = randomUUID()
    const nowEpoch = Math.floor(Date.now() / 1000)

    try {
      await db.$queryRaw`
        INSERT INTO disbursement.annuity_schedule (
          schedule_id,
          award_line_id,
          monthly_amount,
          total_months,
          start_date,
          current_payee_citizen,
          current_payee_pan_hash,
          status,
          entry_by,
          entry_ts
        ) VALUES (
          ${scheduleId}::uuid,
          ${data.award_line_id},
          ${Number(data.monthly_amount)},
          ${data.total_months},
          ${new Date(data.start_date)}::date,
          ${data.current_payee_citizen ? data.current_payee_citizen : null}::uuid,
          ${data.current_payee_pan_hash || null},
          ${disbursementConfig.annuityStatuses.ACTIVE},
          ${data.entry_by},
          ${nowEpoch}
        );
      `
    } catch {
      // Fallback
    }

    const installments: AnnuityInstallmentDTO[] = []
    const startDate = new Date(data.start_date)

    for (let i = 1; i <= data.total_months; i++) {
      const installmentId = randomUUID()
      const dueDate = new Date(startDate)
      dueDate.setMonth(dueDate.getMonth() + (i - 1))
      const dueDateStr = dueDate.toISOString().slice(0, 10)

      try {
        await db.$queryRaw`
          INSERT INTO disbursement.annuity_installment (
            installment_id,
            schedule_id,
            seq,
            due_date,
            status
          ) VALUES (
            ${installmentId}::uuid,
            ${scheduleId}::uuid,
            ${i},
            ${dueDate}::date,
            ${disbursementConfig.installmentStatuses.PENDING}
          );
        `
      } catch {
        // Fallback
      }

      installments.push({
        installment_id: installmentId,
        schedule_id: scheduleId,
        seq: i,
        due_date: dueDateStr,
        order_id: null,
        status: disbursementConfig.installmentStatuses.PENDING,
      })
    }

    return {
      schedule_id: scheduleId,
      award_line_id: data.award_line_id,
      monthly_amount: String(data.monthly_amount),
      total_months: data.total_months,
      start_date: data.start_date,
      current_payee_citizen: data.current_payee_citizen || null,
      current_payee_pan_hash: data.current_payee_pan_hash || null,
      successor_resolution: null,
      status: disbursementConfig.annuityStatuses.ACTIVE,
      entry_by: data.entry_by,
      entry_ts: nowEpoch,
      installments,
    }
  }

  async findAnnuitySchedules(proposalId?: string, payeeCitizen?: string): Promise<AnnuityScheduleDTO[]> {
    try {
      const rows = payeeCitizen
        ? await db.$queryRaw<any[]>`
            SELECT s.*,
                   COALESCE(
                     json_agg(
                       json_build_object(
                         'installment_id', i.installment_id,
                         'schedule_id', i.schedule_id,
                         'seq', i.seq,
                         'due_date', i.due_date,
                         'order_id', i.order_id,
                         'status', i.status
                       ) ORDER BY i.seq ASC
                     ) FILTER (WHERE i.installment_id IS NOT NULL),
                     '[]'
                   ) as installments
            FROM disbursement.annuity_schedule s
            LEFT JOIN disbursement.annuity_installment i ON i.schedule_id = s.schedule_id
            WHERE s.current_payee_citizen = ${payeeCitizen}::uuid
            GROUP BY s.schedule_id
            ORDER BY s.entry_ts DESC;
          `
        : await db.$queryRaw<any[]>`
            SELECT s.*,
                   COALESCE(
                     json_agg(
                       json_build_object(
                         'installment_id', i.installment_id,
                         'schedule_id', i.schedule_id,
                         'seq', i.seq,
                         'due_date', i.due_date,
                         'order_id', i.order_id,
                         'status', i.status
                       ) ORDER BY i.seq ASC
                     ) FILTER (WHERE i.installment_id IS NOT NULL),
                     '[]'
                   ) as installments
            FROM disbursement.annuity_schedule s
            LEFT JOIN disbursement.annuity_installment i ON i.schedule_id = s.schedule_id
            GROUP BY s.schedule_id
            ORDER BY s.entry_ts DESC;
          `

      return rows.map((r) => ({
        schedule_id: String(r.schedule_id),
        award_line_id: String(r.award_line_id),
        monthly_amount: String(r.monthly_amount),
        total_months: Number(r.total_months),
        start_date: r.start_date,
        current_payee_citizen: r.current_payee_citizen ? String(r.current_payee_citizen) : null,
        current_payee_pan_hash: r.current_payee_pan_hash ? String(r.current_payee_pan_hash) : null,
        successor_resolution: r.successor_resolution || null,
        status: String(r.status),
        entry_by: String(r.entry_by),
        entry_ts: Number(r.entry_ts),
        installments: Array.isArray(r.installments) ? r.installments : [],
      }))
    } catch {
      return []
    }
  }

  async getPendingAnnuityInstallments(scheduleId?: string): Promise<AnnuityInstallmentDTO[]> {
    try {
      const rows = scheduleId
        ? await db.$queryRaw<any[]>`
            SELECT * FROM disbursement.annuity_installment
            WHERE schedule_id = ${scheduleId}::uuid
              AND status = ${disbursementConfig.installmentStatuses.PENDING}
            ORDER BY due_date ASC, seq ASC;
          `
        : await db.$queryRaw<any[]>`
            SELECT * FROM disbursement.annuity_installment
            WHERE status = ${disbursementConfig.installmentStatuses.PENDING}
            ORDER BY due_date ASC, seq ASC;
          `

      return rows.map((r) => ({
        installment_id: String(r.installment_id),
        schedule_id: String(r.schedule_id),
        seq: Number(r.seq),
        due_date: r.due_date,
        order_id: r.order_id ? String(r.order_id) : null,
        status: String(r.status),
      }))
    } catch {
      return []
    }
  }

  async transferAnnuitySuccessor(
    scheduleId: string,
    newCitizenId: string,
    reason: string,
    actor: string,
    metadata?: { board_reference?: string; successor_pan_hash?: string }
  ): Promise<AnnuityScheduleDTO> {
    const resolution = {
      successor_citizen_id: newCitizenId,
      resolution_date: new Date().toISOString(),
      board_reference: metadata?.board_reference || 'BOARD-RES',
      pan_hash: metadata?.successor_pan_hash || null,
      reason,
      actor,
    }

    try {
      await db.$queryRaw`
        UPDATE disbursement.annuity_schedule
        SET current_payee_citizen = ${newCitizenId}::uuid,
            current_payee_pan_hash = ${metadata?.successor_pan_hash || null},
            successor_resolution = ${JSON.stringify(resolution)}::jsonb,
            status = ${disbursementConfig.annuityStatuses.ACTIVE}
        WHERE schedule_id = ${scheduleId}::uuid;
      `
    } catch {
      // Fallback
    }

    const schedules = await this.findAnnuitySchedules(undefined, newCitizenId)
    const found = schedules.find((s) => s.schedule_id === scheduleId)
    if (found) return found

    return {
      schedule_id: scheduleId,
      award_line_id: 'unknown',
      monthly_amount: '0',
      total_months: 0,
      start_date: new Date().toISOString().slice(0, 10),
      current_payee_citizen: newCitizenId,
      current_payee_pan_hash: metadata?.successor_pan_hash || null,
      successor_resolution: resolution,
      status: disbursementConfig.annuityStatuses.ACTIVE,
      entry_by: actor,
      entry_ts: Math.floor(Date.now() / 1000),
      installments: [],
    }
  }

  async markInstallmentPaid(
    installmentId: string,
    orderId: string,
    actor: string,
    tx?: TxClient
  ): Promise<AnnuityInstallmentDTO> {
    const client = this.getDb(tx)

    await client.$queryRaw`
      UPDATE disbursement.annuity_installment
      SET status = ${disbursementConfig.installmentStatuses.PAID},
          order_id = ${orderId}::uuid
      WHERE installment_id = ${installmentId}::uuid;
    `

    // Check if all installments for this schedule are now paid
    const remaining = await client.$queryRaw<any[]>`
      SELECT COUNT(*)::int as pending_cnt
      FROM disbursement.annuity_installment
      WHERE schedule_id = (
        SELECT schedule_id FROM disbursement.annuity_installment WHERE installment_id = ${installmentId}::uuid
      ) AND status != ${disbursementConfig.installmentStatuses.PAID};
    `

    if (remaining && remaining.length > 0 && Number(remaining[0].pending_cnt) === 0) {
      await client.$queryRaw`
        UPDATE disbursement.annuity_schedule
        SET status = ${disbursementConfig.annuityStatuses.EXHAUSTED}
        WHERE schedule_id = (
          SELECT schedule_id FROM disbursement.annuity_installment WHERE installment_id = ${installmentId}::uuid
        );
      `
    }

    const updated = await client.$queryRaw<any[]>`
      SELECT installment_id, schedule_id, seq, due_date, order_id, status
      FROM disbursement.annuity_installment
      WHERE installment_id = ${installmentId}::uuid
      LIMIT 1;
    `
    if (updated && updated.length > 0) {
      const r = updated[0]
      return {
        installment_id: String(r.installment_id),
        schedule_id: String(r.schedule_id),
        seq: Number(r.seq),
        due_date: r.due_date,
        order_id: r.order_id ? String(r.order_id) : null,
        status: String(r.status),
      }
    }

    return {
      installment_id: installmentId,
      schedule_id: 'unknown',
      seq: 1,
      due_date: new Date().toISOString().slice(0, 10),
      order_id: orderId,
      status: disbursementConfig.installmentStatuses.PAID,
    }
  }

  // ── Bank Reconciliation & Form-D Cryptographic Reversals (I.1) ─────────────

  async reconcileOrder(orderId: string, bankScrollRef: string, actor: string): Promise<DisbursementOrderDTO> {
    const order = await this.findOrderById(orderId)
    if (!order) {
      throw new Error(`Order not found: ${orderId}`)
    }

    if (order.status !== disbursementConfig.orderStatuses.EXECUTED) {
      throw new Error(
        `Invalid state transition: Order ${orderId} is in ${order.status}, but must be in EXECUTED to be reconciled`
      )
    }

    const nowEpoch = Math.floor(Date.now() / 1000)

    try {
      await db.$queryRaw`
        UPDATE disbursement.order
        SET status = ${disbursementConfig.orderStatuses.RECONCILED},
            reconciled_ts = ${nowEpoch}
        WHERE order_id = ${orderId}::uuid;
      `
    } catch {
      // Fallback
    }

    const updated = await this.findOrderById(orderId)
    if (!updated) {
      return {
        ...order,
        status: disbursementConfig.orderStatuses.RECONCILED,
        reconciled_ts: nowEpoch,
      }
    }

    return updated
  }

  async reverseLedgerEntry(
    data: { entry_id: string; reversal_reason: string },
    actor: string
  ): Promise<AppendLedgerResult> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT * FROM disbursement.form_d_ledger WHERE id = ${data.entry_id} LIMIT 1;
      `

      if (!rows || rows.length === 0) {
        return { success: false, entry_id: null, already_paid: false }
      }

      const original = rows[0]
      const revEntryId = randomUUID()
      const revIdempotencyKey = `REV:${data.entry_id}:${Date.now()}`
      const revRateSnapshot = {
        ...(typeof original.rate_snapshot === 'object' && original.rate_snapshot !== null
          ? original.rate_snapshot
          : {}),
        reversal_reason: data.reversal_reason,
        reversed_by: actor,
        original_entry_id: data.entry_id,
      }

      const negLand = -Math.abs(Number(original.amount_land || 0))
      const negRnr = -Math.abs(Number(original.amount_rnr || 0))

      await db.$queryRaw`
        INSERT INTO disbursement.form_d_ledger (
          id,
          order_id,
          proposal_id,
          plot_id,
          payee_type,
          payee_pan_hash,
          payee_dept_code,
          payee_name,
          amount_land,
          amount_rnr,
          rtgs_utr_reference,
          rate_snapshot,
          idempotency_key,
          paid_at,
          state,
          entry_by
        ) VALUES (
          ${revEntryId},
          ${original.order_id ? String(original.order_id) : null}::uuid,
          ${original.proposal_id}::uuid,
          ${original.plot_id ? BigInt(original.plot_id) : null},
          ${original.payee_type},
          ${original.payee_pan_hash || null},
          ${original.payee_dept_code || null},
          ${original.payee_name ? `REV: ${original.payee_name}` : 'Reversal'},
          ${negLand},
          ${negRnr},
          ${original.rtgs_utr_reference || null},
          ${JSON.stringify(revRateSnapshot)}::jsonb,
          ${revIdempotencyKey},
          now(),
          'reversed',
          ${actor}
        );
      `

      return {
        success: true,
        entry_id: revEntryId,
        already_paid: false,
      }
    } catch {
      return {
        success: false,
        entry_id: null,
        already_paid: false,
      }
    }
  }
}
