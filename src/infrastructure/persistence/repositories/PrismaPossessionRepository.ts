import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { db } from '@/lib/db';
import type { TxClient } from '@/core/database/ITransactionManager';
import {
  IPossessionRepository,
  UnlockGateStatus,
  PossessionStatusSummary,
  PossessionRecordEntity,
  RegisteredMobileDevice,
  CbaPossessionProposalResult,
  ProposalSummaryForPossession,
} from '@/modules/possession/interfaces/IPossessionRepository';
import {
  GpsPoint,
  StructureCheckItem,
  PillarCoordinate,
  DirectPossessionInput,
  CreateCbaPossessionProposalInput,
  VerifyCbaChecklistItemInput,
} from '@/shared/schemas/possession.schema';
import { RESOLVED_EVICTION_STATUSES } from '@/shared/schemas/encroachment.schema';
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config';
import { disbursementConfig } from '@/core/config/disbursement.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService';
import { nowEpoch } from '@/shared/utils/epoch';

function pointInRing(point: [number, number], ring: number[][]): boolean {
  const [x, y] = point; // x = lon, y = lat
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];

    const intersect = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function isPointInPolygonCoords(point: [number, number], rings: number[][][]): boolean {
  if (!rings || rings.length === 0) return false;
  if (!pointInRing(point, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(point, rings[i])) return false;
  }
  return true;
}

export function isPointInGeoJson(point: { lat: number; lon: number }, geoJson: any): boolean {
  try {
    const obj = typeof geoJson === 'string' ? JSON.parse(geoJson) : geoJson;
    const geometry = obj.type === 'Feature'
      ? obj.geometry
      : obj.type === 'FeatureCollection'
      ? obj.features?.[0]?.geometry
      : obj;
    if (!geometry) return false;

    const p: [number, number] = [point.lon, point.lat]; // GeoJSON standard: [longitude, latitude]

    if (geometry.type === 'Polygon') {
      return isPointInPolygonCoords(p, geometry.coordinates);
    } else if (geometry.type === 'MultiPolygon') {
      return geometry.coordinates.some((polyCoords: any) => isPointInPolygonCoords(p, polyCoords));
    }
    return false;
  } catch {
    return false;
  }
}

export function evaluateFreezeDiff(
  capturedTs: number | bigint,
  structures: any[],
  freezeId?: string
): { total: number; matched: number; flagged: number; details: any[] } {
  let flagged = 0;
  let matched = 0;
  const freezeTs = Number(capturedTs);

  const details = (structures || []).map((item) => {
    const builtTs =
      item.built_ts !== undefined && item.built_ts !== null && item.built_ts !== ''
        ? Number(item.built_ts)
        : item.entry_ts !== undefined && item.entry_ts !== null && item.entry_ts !== ''
        ? Number(item.entry_ts)
        : null;

    const isFlagged = builtTs !== null && builtTs > freezeTs;
    const ref = item.ref || item.id || item.paf_code || item.asset_id;

    if (isFlagged) {
      flagged++;
      return {
        structure_ref: ref,
        status: 'FLAGGED',
        reason: 'Structure detected post-notification satellite freeze',
        built_ts: builtTs,
        freeze_ts: freezeTs,
        freeze_id: freezeId,
      };
    } else {
      matched++;
      return {
        structure_ref: ref,
        status: 'MATCH',
        built_ts: builtTs,
        freeze_ts: freezeTs,
        freeze_id: freezeId,
      };
    }
  });

  return {
    total: (structures || []).length,
    matched,
    flagged,
    details,
  };
}

export class PrismaPossessionRepository implements IPossessionRepository {
  private async safeQuery<T>(fn: () => Promise<T> | undefined, fallback: T): Promise<T> {
    try {
      const res = await Promise.resolve(fn());
      return res === undefined ? fallback : res;
    } catch {
      return fallback;
    }
  }

  async checkUnlockGate(proposalId: string): Promise<UnlockGateStatus> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT * FROM possession.check_unlock_gate(${proposalId}::uuid);
      `;

      if (!rows || rows.length === 0) {
        return {
          can_dispatch: false,
          acq_mode_id: 0,
          mode_name: 'Unknown',
          award_published: false,
          window_cleared: false,
          active_grievance_count: 0,
          deed_executed: false,
          payment_recorded: false,
          s11_notified: false,
          active_encroachment_count: 0,
          freeze_baseline_captured: false,
          form_ii_verified: false,
          rr_payment_cleared: false,
          blockers: ['PROPOSAL_NOT_FOUND'],
        };
      }

      const r = rows[0];
      return {
        can_dispatch: Boolean(r.can_dispatch),
        acq_mode_id: r.acq_mode_id != null ? Number(r.acq_mode_id) : 0,
        mode_name: String(r.mode_name || 'Unknown'),
        award_published: Boolean(r.award_published),
        window_cleared: Boolean(r.window_cleared),
        active_grievance_count: Number(r.active_grievance_count ?? 0),
        deed_executed: Boolean(r.deed_executed),
        payment_recorded: Boolean(r.payment_recorded),
        s11_notified: Boolean(r.s11_notified),
        active_encroachment_count: Number(r.active_encroachment_count ?? 0),
        freeze_baseline_captured: Boolean(r.freeze_baseline_captured),
        form_ii_verified: Boolean(r.form_ii_verified),
        rr_payment_cleared: Boolean(r.rr_payment_cleared),
        blockers: Array.isArray(r.blockers) ? r.blockers : [],
      };
    } catch (err: any) {
      console.warn('[PrismaPossessionRepository.checkUnlockGate] Falling back to Prisma evaluation due to DB function error:', err?.message);
      return this.evaluateUnlockGateFallback(proposalId);
    }
  }

  private async evaluateUnlockGateFallback(proposalId: string): Promise<UnlockGateStatus> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: {
        acq_mode_id: true,
        gazette_s11_dt: true,
        deed_reg_dt: true,
      },
    });

    if (!proposal || proposal.acq_mode_id == null) {
      return {
        can_dispatch: false,
        acq_mode_id: 0,
        mode_name: 'Unknown',
        award_published: false,
        window_cleared: false,
        active_grievance_count: 0,
        deed_executed: false,
        payment_recorded: false,
        s11_notified: false,
        active_encroachment_count: 0,
        freeze_baseline_captured: false,
        form_ii_verified: false,
        rr_payment_cleared: false,
        blockers: [!proposal ? 'PROPOSAL_NOT_FOUND' : 'ACQUISITION_MODE_MISSING'],
      };
    }

    const modeId = Number(proposal.acq_mode_id);
    const s11Notified = Boolean(proposal.gazette_s11_dt);
    const deedExecuted = Boolean(proposal.deed_reg_dt);

    // M4 award check in payroll schema
    const awardRecord = await Promise.resolve(
      db.compensation_payroll?.findFirst?.({
        where: {
          proposal_id: proposalId,
          state: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
        },
      })
    ).catch(() => null);
    const awardPublished = Boolean(awardRecord);

    // Public window check (claims.notification_publication FORM_III & claims.form_i_claim transparency_window_ends_at)
    const windowClaim = await Promise.resolve(
      db.form_i_claim?.findFirst?.({
        where: {
          proposal_id: proposalId,
          transparency_window_ends_at: { gt: new Date() },
        },
      })
    ).catch(() => null);
    const unclearedFormIiiRows = await Promise.resolve(
      db.$queryRaw<any[]>`
        SELECT 1 FROM claims.notification_publication
        WHERE proposal_id = ${proposalId}::uuid
          AND is_window_clear = FALSE
          AND publication_type = 'FORM_III'
        LIMIT 1;
      `
    ).catch(() => [] as any[]);
    const windowCleared = !windowClaim && !(Array.isArray(unclearedFormIiiRows) && unclearedFormIiiRows.length > 0);

    // Active grievances check (claims schema)
    const activeGrievanceCount = Number(
      await Promise.resolve(
        db.grievance?.count?.({
          where: {
            capa_status: { in: ['OPEN', 'IN_REVIEW'] },
            OR: [
              { related_type: 'proposal', related_id: proposalId },
              { related_id: proposalId },
            ],
          },
        })
      ).catch(() => 0)
    ) || 0;

    // Active encroachments check (possession.encroachment excluding resolved statuses)
        const activeEncroachmentCount = db.encroachment?.count
          ? Number(
              await Promise.resolve(
                db.encroachment.count({
                  where: {
                    proposal_id: proposalId,
                    eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] },
                  },
                })
              ).catch(() => 0)
            ) || 0
          : 0;

        // Satellite freeze baseline check (master.satellite_freeze)
        const freezeCount = db.satellite_freeze?.count
          ? Number(
              await Promise.resolve(
                db.satellite_freeze.count({
                  where: { proposal_id: proposalId },
                })
              ).catch(() => 0)
            ) || 0
          : 0;
        const freezeBaselineCaptured = freezeCount > 0;

        // Form-II Land Use Certificate verification (public.document_instance)
        const formIiDoc = db.document_instance?.findFirst
          ? await Promise.resolve(
              db.document_instance.findFirst({
                where: {
                  OR: [
                    { application_id: proposalId },
                    { context_id: proposalId },
                  ],
                  template_code: { in: ['FORM_II', 'CLAIM_FORM_II'] },
                  status: {
                    in: [
                      WORKFLOW_STAGE.APPROVED,
                      WORKFLOW_STAGE.SIGNED,
                      WORKFLOW_STAGE.SIGNED_AND_LOCKED,
                      WORKFLOW_STAGE.COMPLETED,
                    ],
                  },
                },
                select: { document_instance_id: true },
              })
            ).catch(() => null)
          : null;
    const formIiVerified = Boolean(formIiDoc);

    // M8 compensation payment / escrow check (disbursement.order + disbursement.form_d_ledger)
    const settledOrderStatuses = [
      disbursementConfig.orderStatuses.EXECUTED,
      disbursementConfig.orderStatuses.RECONCILED,
      'PAID',
      disbursementConfig.orderStatuses.SETTLED,
    ];
    const paymentOrder = await Promise.resolve(
      db.order?.findFirst?.({
        where: {
          proposal_id: proposalId,
          status: { in: settledOrderStatuses },
        },
      })
    ).catch(() => null);
    const ledgerEntry = !paymentOrder && db.form_d_ledger?.findFirst
          ? await Promise.resolve(
              db.form_d_ledger.findFirst({
                where: {
                  proposal_id: proposalId,
                  state: { in: ['executed', 'EXECUTED', 'RELEASED', 'released', 'SETTLED', 'settled', 'RECONCILED', 'reconciled'] },
                },
              })
            ).catch(() => null)
          : null;
    const paymentRecorded = Boolean(paymentOrder || ledgerEntry);

    // M7 R&R payroll & settlement check (rnr.payroll + settled R&R order or Form-D R&R ledger)
        let rrPaymentCleared = true;
        if (db.payroll?.findMany) {
          const rnrPayrolls = await Promise.resolve(
        db.payroll.findMany({
          where: {
            proposal_id: proposalId,
            state: { not: WORKFLOW_STATES.RNR_PAYROLL.REJECTED },
          },
          select: {
            id: true,
            state: true,
            total_award: true,
          },
        })
      ).catch(() => [] as any[]);

      if (Array.isArray(rnrPayrolls) && rnrPayrolls.length > 0) {
        const approvedRnrStates = new Set<string>([
          WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
          'approved',
          'published',
        ]);
        const allApproved = rnrPayrolls.every((rp: any) => approvedRnrStates.has(String(rp.state)));
        const hasPayableRnr = rnrPayrolls.some((rp: any) => Number(rp.total_award || 0) > 0);

        if (!allApproved) {
          rrPaymentCleared = false;
        } else if (hasPayableRnr) {
          const rnrOrder = await Promise.resolve(
            db.order?.findFirst?.({
              where: {
                proposal_id: proposalId,
                status: { in: settledOrderStatuses },
                OR: [
                  {
                    order_type: {
                      in: [
                        disbursementConfig.orderTypes.RNR,
                        disbursementConfig.orderTypes.COMBINED,
                        disbursementConfig.orderTypes.COLLECTOR_DEPOSIT,
                        disbursementConfig.orderTypes.TREASURY_ESCROW,
                        disbursementConfig.orderTypes.TRIBUNAL,
                      ],
                    },
                  },
                  {
                    order_line: {
                      some: { source_module: disbursementConfig.sourceModules.RNR_PAYROLL },
                    },
                  },
                ],
              },
            })
          ).catch(() => null);

          const rnrLedger = !rnrOrder && db.form_d_ledger?.findFirst
                      ? await Promise.resolve(
                db.form_d_ledger.findFirst({
                  where: {
                    proposal_id: proposalId,
                    amount_rnr: { gt: 0 },
                    state: { in: ['executed', 'EXECUTED', 'RELEASED', 'released', 'SETTLED', 'settled', 'RECONCILED', 'reconciled'] },
                  },
                })
              ).catch(() => null)
            : null;

          rrPaymentCleared = Boolean(rnrOrder || rnrLedger);
        }
      }
    }

    // Stage-II Forest Clearance in edx schema
        const forestStage2 = await Promise.resolve(
          db.exchange?.findFirst?.({
            where: {
              entity_id: proposalId,
              exchange_type: { in: ['FCA_STAGE_II', 'FOREST_STAGE2'] },
              outcome_code: WORKFLOW_STAGE.APPROVED,
            },
          })
        ).catch(() => null);

    const blockers: string[] = [];

    if (modeId === ACQ_MODE_ID.CBA) {
      // Mode 1: CBA (A&D) Act 1957 — 7-point pre-dispatch check (S11 Gazette + Award + Window + Grievances + Encroachment + Freeze)
      if (!s11Notified) blockers.push('S11_GAZETTE_NOT_PUBLISHED');
      if (!awardPublished) blockers.push('AWARD_NOT_PUBLISHED');
      if (!windowCleared) blockers.push('PUBLIC_WINDOW_OPEN');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
      if (activeEncroachmentCount > 0) blockers.push('ACTIVE_ENCROACHMENT_PRESENT');
      if (!freezeBaselineCaptured) blockers.push('FREEZE_BASELINE_MISSING');
    } else if (modeId === ACQ_MODE_ID.RFCTLARR) {
      // Mode 2: RFCTLARR 2013 §38(1) — Compensation & R&R settlement MUST precede physical possession
      if (!awardPublished) blockers.push('AWARD_NOT_PUBLISHED');
      if (!windowCleared) blockers.push('PUBLIC_WINDOW_OPEN');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
      if (activeEncroachmentCount > 0) blockers.push('ACTIVE_ENCROACHMENT_PRESENT');
      if (!paymentRecorded || !rrPaymentCleared) blockers.push('SECTION_38_DEPOSIT_PENDING');
    } else if (modeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
      // Mode 6: Direct Purchase — Registered deed + M8 payment + 0 grievances + 0 encroachments
      if (!deedExecuted) blockers.push('DEED_NOT_EXECUTED');
      if (!paymentRecorded) blockers.push('DISBURSEMENT_NOT_RECORDED');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
      if (activeEncroachmentCount > 0) blockers.push('ACTIVE_ENCROACHMENT_PRESENT');
    } else if (modeId === ACQ_MODE_ID.GOVT_TRANSFER || modeId === ACQ_MODE_ID.LEASE_GOVT) {
      // Modes 3 & 4: Govt Transfer / Govt Lease
      if (!deedExecuted) blockers.push('CONVEYANCE_NOT_EXECUTED');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
      if (activeEncroachmentCount > 0) blockers.push('ACTIVE_ENCROACHMENT_PRESENT');
    } else if (modeId === ACQ_MODE_ID.FOREST_DIVERSION) {
      // Mode 5: Forest Diversion
      if (!deedExecuted) blockers.push('CONVEYANCE_NOT_EXECUTED');
      if (!forestStage2) blockers.push('STAGE_II_FOREST_CLEARANCE_PENDING');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
      if (activeEncroachmentCount > 0) blockers.push('ACTIVE_ENCROACHMENT_PRESENT');
    } else {
      blockers.push('UNSUPPORTED_ACQUISITION_MODE');
    }

    const modeNames: Record<number, string> = {
      [ACQ_MODE_ID.CBA]: 'CBA (A&D) Act',
      [ACQ_MODE_ID.RFCTLARR]: 'RFCTLARR Act',
      [ACQ_MODE_ID.GOVT_TRANSFER]: 'Govt Transfer',
      [ACQ_MODE_ID.LEASE_GOVT]: 'Govt Lease',
      [ACQ_MODE_ID.FOREST_DIVERSION]: 'Forest Diversion',
      [ACQ_MODE_ID.DIRECT_PURCHASE]: 'Direct Purchase',
    };

    return {
      can_dispatch: blockers.length === 0,
      acq_mode_id: modeId,
      mode_name: modeNames[modeId] || 'Unknown',
      award_published: awardPublished,
      window_cleared: windowCleared,
      active_grievance_count: activeGrievanceCount,
      deed_executed: deedExecuted,
      payment_recorded: paymentRecorded,
      s11_notified: s11Notified,
      active_encroachment_count: activeEncroachmentCount,
      freeze_baseline_captured: freezeBaselineCaptured,
      form_ii_verified: formIiVerified,
      rr_payment_cleared: rrPaymentCleared,
      blockers,
    };
  }

  async getStatus(proposalId: string): Promise<PossessionStatusSummary> {
    const rows = await db.$queryRaw<any[]>`
      SELECT * FROM possession.get_status(${proposalId}::uuid);
    `;

    if (!rows || rows.length === 0) {
      return {
        total_plots: 0,
        plots_possessed: 0,
        plots_pending: 0,
        possession_records: 0,
        latest_record_id: null,
        latest_status: null,
        latest_taken_ts: null,
        all_locked: false,
      };
    }

    const r = rows[0];
    return {
      total_plots: Number(r.total_plots || 0),
      plots_possessed: Number(r.plots_possessed || 0),
      plots_pending: Number(r.plots_pending || 0),
      possession_records: Number(r.possession_records || 0),
      latest_record_id: r.latest_record_id || null,
      latest_status: r.latest_status || null,
      latest_taken_ts: r.latest_taken_ts ? Number(r.latest_taken_ts) : null,
      all_locked: Boolean(r.all_locked),
    };
  }

  private mapRecord(r: any): PossessionRecordEntity {
    return {
      ...r,
      schedule_ids: (r.schedule_ids || []) as bigint[],
      gps_trace: (r.gps_trace as GpsPoint[]) || [],
      structure_check: (r.structure_check as StructureCheckItem[]) || [],
      freeze_diff: (r.freeze_diff as Record<string, any>) || {},
      pillars: Array.isArray(r.pillars) ? (r.pillars as PillarCoordinate[]) : [],
      poss_proposal_id: r.poss_proposal_id ?? null,
      handover_type: (r.handover_type as 'PHYSICAL' | 'SYMBOLIC') || 'PHYSICAL',
      closure_error_meters: r.closure_error_meters ?? null,
      deed_reference: r.deed_reference ?? null,
      collector_memo_no: r.collector_memo_no ?? null,
      seller_acknowledged: Boolean(r.seller_acknowledged),
      seller_signed_name: r.seller_signed_name ?? null,
      seller_signed_date: r.seller_signed_date ?? null,
      seller_proof_file_id: r.seller_proof_file_id ?? null,
    };
  }

  async findById(possessionId: string, tx?: TxClient): Promise<PossessionRecordEntity | null> {
      const r = await this.getDb(tx).record.findUnique({
        where: { possession_id: possessionId },
      });

      if (!r) return null;
      return this.mapRecord(r);
    }

    async findByProposalId(proposalId: string, tx?: TxClient): Promise<PossessionRecordEntity[]> {
      const records = await this.getDb(tx).record.findMany({
        where: { proposal_id: proposalId, superseded_by: null },
        orderBy: { entry_ts: 'desc' },
      });

      return records.map((r) => this.mapRecord(r));
    }

    private getDb(tx?: TxClient): any {
        if (tx) return tx;
        return db;
      }

  async createRecord(record: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity> {
    const client = this.getDb(tx);
    const epochTs = nowEpoch();
    const created = await client.record.create({
      data: {
        possession_id: record.possession_id!,
        proposal_id: record.proposal_id!,
        poss_proposal_id: record.poss_proposal_id ?? null,
        schedule_ids: record.schedule_ids || [],
        claim_id: record.claim_id ?? null,
        gps_trace: (record.gps_trace as object) || [],
        geofence_valid: record.geofence_valid ?? false,
        photo_file_ids: record.photo_file_ids || [],
        structure_check: (record.structure_check as object) || [],
        freeze_diff: (record.freeze_diff as object) || {},
        form_ii_instance_id: record.form_ii_instance_id ?? null,
        form_iii_publication_id: record.form_iii_publication_id ?? null,
        form_iv_instance_id: record.form_iv_instance_id ?? null,
        handover_type: record.handover_type || 'PHYSICAL',
        pillars: (record.pillars as object) || [],
        closure_error_meters: record.closure_error_meters ?? null,
        deed_reference: record.deed_reference ?? null,
        collector_memo_no: record.collector_memo_no ?? null,
        manager_signed: record.manager_signed ?? false,
        collector_signed: record.collector_signed ?? false,
        seller_acknowledged: record.seller_acknowledged ?? false,
        seller_signed_name: record.seller_signed_name ?? null,
        seller_signed_date: record.seller_signed_date
          ? record.seller_signed_date instanceof Date
            ? record.seller_signed_date
            : new Date(record.seller_signed_date)
          : null,
        seller_proof_file_id: record.seller_proof_file_id ?? null,
        status: record.status || WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
        device_id: record.device_id ?? null,
        client_ts: record.client_ts || epochTs,
        taken_by: record.taken_by || 'system',
        taken_ts: record.taken_ts || epochTs,
        entry_by: record.entry_by || 'system',
      },
    });

    return this.mapRecord(created);
  }

  async updateRecord(possessionId: string, data: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity> {
    const runUpdate = async (client: any): Promise<PossessionRecordEntity> => {
      const updated = await client.record.update({
        where: { possession_id: possessionId },
        data: {
          ...(data.poss_proposal_id !== undefined ? { poss_proposal_id: data.poss_proposal_id } : {}),
          ...(data.handover_type ? { handover_type: data.handover_type } : {}),
          ...(data.pillars !== undefined ? { pillars: data.pillars as object } : {}),
          ...(data.closure_error_meters !== undefined ? { closure_error_meters: data.closure_error_meters } : {}),
          ...(data.deed_reference !== undefined ? { deed_reference: data.deed_reference } : {}),
          ...(data.collector_memo_no !== undefined ? { collector_memo_no: data.collector_memo_no } : {}),
          ...(data.geofence_valid !== undefined ? { geofence_valid: data.geofence_valid } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.gps_trace ? { gps_trace: data.gps_trace as object } : {}),
          ...(data.photo_file_ids ? { photo_file_ids: data.photo_file_ids } : {}),
          ...(data.structure_check ? { structure_check: data.structure_check as object } : {}),
          ...(data.freeze_diff ? { freeze_diff: data.freeze_diff as object } : {}),
          ...(data.form_ii_instance_id !== undefined ? { form_ii_instance_id: data.form_ii_instance_id } : {}),
          ...(data.form_iii_publication_id !== undefined ? { form_iii_publication_id: data.form_iii_publication_id } : {}),
          ...(data.form_iv_instance_id !== undefined ? { form_iv_instance_id: data.form_iv_instance_id } : {}),
          ...(data.manager_signed !== undefined ? { manager_signed: data.manager_signed } : {}),
          ...(data.manager_signed_by ? { manager_signed_by: data.manager_signed_by } : {}),
          ...(data.manager_signed_ts ? { manager_signed_ts: data.manager_signed_ts } : {}),
          ...(data.collector_signed !== undefined ? { collector_signed: data.collector_signed } : {}),
          ...(data.collector_signed_by ? { collector_signed_by: data.collector_signed_by } : {}),
          ...(data.collector_signed_name ? { collector_signed_name: data.collector_signed_name } : {}),
          ...(data.collector_signed_designation ? { collector_signed_designation: data.collector_signed_designation } : {}),
          ...(data.collector_signed_date ? { collector_signed_date: data.collector_signed_date } : {}),
          ...(data.collector_proof_file_id ? { collector_proof_file_id: data.collector_proof_file_id } : {}),
          ...(data.seller_acknowledged !== undefined ? { seller_acknowledged: data.seller_acknowledged } : {}),
          ...(data.seller_signed_name !== undefined ? { seller_signed_name: data.seller_signed_name } : {}),
          ...(data.seller_signed_date !== undefined
            ? {
                seller_signed_date: data.seller_signed_date
                  ? data.seller_signed_date instanceof Date
                    ? data.seller_signed_date
                    : new Date(data.seller_signed_date)
                  : null,
              }
            : {}),
          ...(data.seller_proof_file_id !== undefined ? { seller_proof_file_id: data.seller_proof_file_id } : {}),
          ...(data.locked_ts ? { locked_ts: data.locked_ts } : {}),
          ...(data.superseded_by !== undefined ? { superseded_by: data.superseded_by } : {}),
          ...(data.rejection_reason ? { rejection_reason: data.rejection_reason } : {}),
          ...(data.incomplete_reason ? { incomplete_reason: data.incomplete_reason } : {}),
          ...(data.follow_up_date ? { follow_up_date: data.follow_up_date } : {}),
          updt_by: data.updt_by || 'system',
          updt_ts: nowEpoch(),
        },
      });

      // Re-fetch record and affected plot_schedule rows after BR-33 trigger fires on SIGNED_LOCKED
      if (data.status === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED) {
        const refreshed =
          typeof client.record?.findUnique === 'function'
            ? await client.record.findUnique({ where: { possession_id: possessionId } })
            : null;
        const scheduleIds = refreshed?.schedule_ids ?? updated?.schedule_ids;
        if (typeof client.plot_schedule?.findMany === 'function' && Array.isArray(scheduleIds) && scheduleIds.length > 0) {
          await client.plot_schedule.findMany({
            where: { schedule_id: { in: scheduleIds } },
            select: { schedule_id: true, poss_status: true },
          });
        }
        return this.mapRecord(refreshed ?? updated);
      }

      return this.mapRecord(updated);
    };

    if (!tx && data.status === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED && typeof db.$transaction === 'function') {
          return db.$transaction(async (innerTx: any) => runUpdate(innerTx));
        }

    return runUpdate(this.getDb(tx));
  }

  async lockRecord(
    possessionId: string,
    data: Partial<PossessionRecordEntity>,
    tx?: TxClient
  ): Promise<PossessionRecordEntity> {
    return this.updateRecord(
      possessionId,
      {
        ...data,
        status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
        locked_ts: data.locked_ts ?? nowEpoch(),
      },
      tx
    );
  }

  async findPlotSchedulesByIds(scheduleIds: bigint[], tx?: TxClient): Promise<any[]> {
      return this.getDb(tx).plot_schedule.findMany({
        where: {
          schedule_id: { in: scheduleIds },
        },
      });
    }

    async findProjectBoundaryByProposalId(proposalId: string, tx?: TxClient): Promise<string | null> {
      const client = this.getDb(tx);
      const rows = await client.$queryRaw<any[]>`
        SELECT p.boundary::text as boundary
        FROM master.project p
        JOIN acquisition.acq_proposal ap ON ap.proj_cd = p.proj_cd
        WHERE ap.proposal_id = ${proposalId}::uuid
        LIMIT 1;
      `.catch(() => [] as any[]);

      return rows[0]?.boundary || null;
    }

    async validateGeofence(gpsTrace: GpsPoint[], projectBoundaryGeoJson: string, tx?: TxClient): Promise<boolean> {
      if (!gpsTrace || gpsTrace.length === 0 || !projectBoundaryGeoJson) {
        return false;
      }

      const client = this.getDb(tx);
      try {
        const rows = await client.$queryRaw<any[]>`
          SELECT possession.validate_geofence(
            ${JSON.stringify(gpsTrace)}::jsonb,
            ${projectBoundaryGeoJson}
          ) as is_valid;
        `;
        if (rows && rows.length > 0 && rows[0].is_valid !== null && rows[0].is_valid !== undefined) {
          return Boolean(rows[0].is_valid);
        }
      } catch {
        // Fall through to ray-casting fallback if PostGIS query fails or function unavailable
      }

      // Ray-casting point-in-polygon algorithm fallback
      try {
        return gpsTrace.every((pt) => isPointInGeoJson(pt, projectBoundaryGeoJson));
      } catch {
        return false;
      }
    }

    async findMobileDevice(deviceId: string, tx?: TxClient): Promise<{ device_id: string; public_key: string | null; status: string } | null> {
      return this.getDb(tx).mobile_device.findUnique({
        where: { device_id: deviceId },
        select: { device_id: true, public_key: true, status: true },
      });
    }

    async findRegisteredMobileDevices(tx?: TxClient): Promise<RegisteredMobileDevice[]> {
      return this.getDb(tx).mobile_device.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { registered_ts: 'desc' },
      select: {
        device_id: true,
        user_id: true,
        device_name: true,
        platform: true,
        app_version: true,
        status: true,
        registered_ts: true,
        last_sync_ts: true,
      },
    });
  }

  async appendSyncOutbox(data: {
    device_id: string;
    payload_type: string;
    payload: any;
    client_ts: bigint;
    signature?: string;
  }, tx?: TxClient): Promise<{ sync_id: string }> {
    const client = this.getDb(tx);
    const created = await client.sync_outbox.create({
      data: {
        device_id: data.device_id,
        payload_type: data.payload_type,
        payload: data.payload,
        client_ts: data.client_ts,
        signature: data.signature,
        server_status: 'PENDING',
      },
      select: { sync_id: true },
    });

    return { sync_id: created.sync_id };
  }

  async updateSyncOutbox(syncId: string, status: string, rejectReason?: string, resultRef?: string, tx?: TxClient): Promise<void> {
    const client = this.getDb(tx);
    await client.sync_outbox.update({
      where: { sync_id: syncId },
      data: {
        server_status: status,
        reject_reason: rejectReason,
        result_ref: resultRef,
        applied_ts: nowEpoch(),
      },
    });
  }

  async checkFreezeDiff(proposalId: string, structures: any[], tx?: TxClient): Promise<{ total: number; matched: number; flagged: number; details: any }> {
      const client = this.getDb(tx);
      try {
        const rows = await client.$queryRaw<any[]>`
          SELECT * FROM possession.check_freeze_diff(
            ${proposalId}::uuid,
            ${JSON.stringify(structures)}::jsonb
          );
        `;
        if (rows && rows.length > 0 && rows[0].total_structures !== undefined) {
          const r = rows[0];
          return {
            total: Number(r.total_structures || 0),
            matched: Number(r.matched || 0),
            flagged: Number(r.flagged || 0),
            details: r.details,
          };
        }
      } catch {
        // In-memory fallback if SQL function or DB is unavailable
      }

      const freeze = await client.satellite_freeze.findFirst({
        where: { proposal_id: proposalId },
        orderBy: { captured_ts: 'desc' },
      }).catch(() => null);

      if (!freeze) {
        return {
          total: 0,
          matched: 0,
          flagged: 0,
          details: { status: 'NO_FREEZE', note: 'Satellite freeze not found — all structures EXEMPT' },
        };
      }

      return evaluateFreezeDiff(freeze.captured_ts, structures, freeze.freeze_id);
    }

    async findM3FormIiInstance(proposalId: string, tx?: TxClient): Promise<{ id: string; status: string; form_data?: any } | null> {
      const doc = await this.getDb(tx).document_instance.findFirst({
        where: {
          OR: [
            { application_id: proposalId },
            { context_id: proposalId },
          ],
          template_code: { in: ['FORM_II', 'CLAIM_FORM_II'] },
        },
        orderBy: { entry_ts: 'desc' },
        select: { document_instance_id: true, status: true, form_data: true },
      });

      if (!doc) return null;
      return {
        id: doc.document_instance_id,
        status: doc.status,
        form_data: doc.form_data,
      };
  }

  async findM3FormIiiPublication(proposalId: string, tx?: TxClient): Promise<{ id: string; is_window_clear: boolean; publication_date?: Date | null; expiry_date?: Date | null } | null> {
      const client = this.getDb(tx);
      try {
        const rows = await client.$queryRaw<any[]>`
          SELECT id, is_window_clear, published_at, expiry_date
          FROM claims.notification_publication
          WHERE proposal_id = ${proposalId}::uuid
            AND publication_type = 'FORM_III'
          ORDER BY created_at DESC
          LIMIT 1;
        `;
        if (!rows || rows.length === 0) return null;
        return {
          id: String(rows[0].id),
          is_window_clear: Boolean(rows[0].is_window_clear),
          publication_date: rows[0].published_at ? new Date(rows[0].published_at) : null,
          expiry_date: rows[0].expiry_date ? new Date(rows[0].expiry_date) : null,
        };
      } catch {
        return null;
      }
    }

    async findProposalAcqMode(proposalId: string, tx?: TxClient): Promise<number | null> {
      const proposal = await this.getDb(tx).acq_proposal.findUnique({
        where: { proposal_id: proposalId },
        select: { acq_mode_id: true },
      });
      return proposal?.acq_mode_id != null ? Number(proposal.acq_mode_id) : null;
    }

    async findProposalById(proposalId: string, tx?: TxClient): Promise<ProposalSummaryForPossession | null> {
      const proposal = await this.getDb(tx).acq_proposal.findUnique({
        where: { proposal_id: proposalId },
        select: {
          proposal_id: true,
          proposal_no: true,
          proj_cd: true,
          mine_cd: true,
          area_cd: true,
          acq_mode_id: true,
          deed_reg_no: true,
          deed_reg_dt: true,
          gazette_s9_ref: true,
          gazette_s11_ref: true,
        },
      });
      if (!proposal) return null;
      return {
        proposal_id: proposal.proposal_id,
        proposal_no: proposal.proposal_no,
      proj_cd: proposal.proj_cd,
      mine_cd: proposal.mine_cd,
      area_cd: proposal.area_cd,
      acq_mode_id: proposal.acq_mode_id != null ? Number(proposal.acq_mode_id) : null,
      deed_reg_no: proposal.deed_reg_no ?? null,
      deed_reg_dt: proposal.deed_reg_dt ?? null,
      gazette_s9_ref: proposal.gazette_s9_ref ?? null,
      gazette_s11_ref: proposal.gazette_s11_ref ?? null,
    };
  }

  async hasPattaClaims(proposalId: string, tx?: TxClient): Promise<boolean> {
      const client = this.getDb(tx);
      try {
        // 1. Check if any share register entry linked to this proposal's plot schedule is PATTA_HOLDER
        const shareRows = await client.$queryRaw<any[]>`
          SELECT 1 FROM claims.share_register sr
          JOIN acquisition.plot_schedule ps ON ps.schedule_id = sr.schedule_id
          WHERE ps.proposal_id = ${proposalId}::uuid
            AND UPPER(COALESCE(sr.owner_type, '')) = 'PATTA_HOLDER'
          LIMIT 1;
        `.catch(() => [] as any[]);
        if (shareRows && shareRows.length > 0) return true;

        // 2. Check if any plot schedule in this proposal has PATTA land type
        const plotRows = await client.$queryRaw<any[]>`
          SELECT 1 FROM acquisition.plot_schedule ps
          JOIN acquisition.plot_schedule_land_type pslt ON pslt.schedule_id = ps.schedule_id
          JOIN master.land_type lt ON lt.landt_id = pslt.landt_id
          WHERE ps.proposal_id = ${proposalId}::uuid
            AND (UPPER(COALESCE(lt.type_name, '')) LIKE '%PATTA%' OR UPPER(COALESCE(lt.category, '')) = 'PATTA')
          LIMIT 1;
        `.catch(() => [] as any[]);
        if (plotRows && plotRows.length > 0) return true;

        // 3. Check public.form_i_claim strictly constrained to this proposal's plot schedule
        const publicClaimRows = await client.$queryRaw<any[]>`
          SELECT 1 FROM public.form_i_claim fic
          WHERE fic.plot_id IN (
            SELECT schedule_id::text FROM acquisition.plot_schedule WHERE proposal_id = ${proposalId}::uuid
          )
          AND (
            UPPER(COALESCE(fic.claim_type, '')) LIKE '%PATTA%'
            OR UPPER(COALESCE(fic.owner_type, '')) = 'PATTA_HOLDER'
            OR UPPER(COALESCE(fic.ownership_source, '')) LIKE '%PATTA%',
        )
        LIMIT 1;
      `.catch(() => [] as any[]);
      if (publicClaimRows && publicClaimRows.length > 0) return true;

      // 4. Check claims.form_i_claim strictly constrained to this proposal's plot schedule via form_i_claim_plot
      const claimsClaimRows = await db.$queryRaw<any[]>`
        SELECT 1 FROM claims.form_i_claim fic
        JOIN claims.form_i_claim_plot ficp ON ficp.form_i_claim_id = fic.id
        WHERE ficp.plot_schedule_id IN (
          SELECT schedule_id::text FROM acquisition.plot_schedule WHERE proposal_id = ${proposalId}::uuid
        )
        AND (
          UPPER(COALESCE(fic.ownership_source, '')) LIKE '%PATTA%'
          OR EXISTS (
            SELECT 1 FROM master.land_owner lo
            WHERE lo.owner_id = fic.owner_id
              AND UPPER(COALESCE(lo.owner_type, '')) LIKE '%PATTA%'
          )
        )
        LIMIT 1;
      `.catch(() => [] as any[]);
      if (claimsClaimRows && claimsClaimRows.length > 0) return true;

      return false;
    } catch {
      return false;
    }
  }

  async createFormIvDocumentInstance(params: {
    id: string;
    proposal_id: string;
    possession_id: string;
    template_code?: string;
    form_data: Record<string, any>;
  }, tx?: TxClient): Promise<void> {
    const client = this.getDb(tx);
    await client.document_instance.create({
      data: {
        document_instance_id: params.id,
        template_code: params.template_code || 'FORM_IV_POSSESSION',
        application_id: params.proposal_id,
        status: 'GENERATED',
        form_data: params.form_data,
        context_id: params.possession_id,
        context_type: 'possession_record',
      },
    }).catch((err: any) => {
      console.warn('[PrismaPossessionRepository] createFormIvDocumentInstance failed:', err);
    });
  }

  async findProposalsWithMetrics(): Promise<any[]> {
    const proposals = await db.acq_proposal.findMany({
      select: {
        proposal_id: true,
        proposal_no: true,
        purpose_justification: true,
        acq_mode_id: true,
        tot_acq_area: true,
        proposal_type: true,
        plot_schedule: {
          select: {
            schedule_id: true,
            plot_no: true,
            poss_status: true,
            to_be_acquired_area: true,
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
      take: 100,
    });

    return Promise.all(
      proposals.map(async (p) => {
        const status = await this.getStatus(p.proposal_id);
        const totalPlots = p.plot_schedule.length;
        const possessedPlots = p.plot_schedule.filter((s) => s.poss_status === 'TAKEN').length;
        return {
          proposal_id: p.proposal_id,
          proposal_code: p.proposal_no || p.proposal_id.slice(0, 8),
          proposal_title: p.purpose_justification,
          proposal_type: p.proposal_type || 'STANDARD_LAP',
          acq_mode_id: Number(p.acq_mode_id || 1),
          total_plots: totalPlots,
          plots_possessed: possessedPlots,
          total_area_acres: Number(p.tot_acq_area || 0),
          status: status.latest_status || (possessedPlots === totalPlots && totalPlots > 0 ? 'SIGNED_LOCKED' : 'AWAITING_DISPATCH'),
          last_action_ts: status.latest_taken_ts,
        };
      })
    );
  }

  async findProposalsForPossession(): Promise<any[]> {
    return this.findProposalsWithMetrics();
  }

  async findPlotsByProposalId(proposalId: string): Promise<any[]> {
    const plots = await db.plot_schedule.findMany({
      where: { proposal_id: proposalId },
      select: {
        schedule_id: true,
        plot_no: true,
        to_be_acquired_area: true,
        poss_status: true,
        mouza_lgd: true,
      },
      orderBy: { schedule_id: 'asc' },
    });

    return plots.map((p) => ({
      schedule_id: p.schedule_id.toString(),
      plot_no: p.plot_no,
      mouza: `Mouza LGD: ${p.mouza_lgd}`,
      area_acres: Number(p.to_be_acquired_area || 0),
      poss_status: p.poss_status || 'PENDING',
    }));
  }

  async findPlotsForProposal(proposalId: string): Promise<any[]> {
    return this.findPlotsByProposalId(proposalId);
  }

  async findPafStructuresForProposal(proposalId: string): Promise<any[]> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT a.asset_id, a.asset_type, a.description, f.family_head_name, f.paf_code
        FROM paf.asset a
        LEFT JOIN paf.paf_family f ON a.paf_id = f.paf_id
        WHERE f.proposal_id = ${proposalId}::uuid
      `;
      if (rows && rows.length > 0) {
        return rows.map((r) => ({
          id: String(r.asset_id || r.paf_code),
          structure_type: r.asset_type || 'STRUCTURE',
          paf_family_name: r.family_head_name || 'Project Affected Family',
          paf_code: r.paf_code,
          paf_asset_id: r.asset_id ? String(r.asset_id) : undefined,
          structure: r.description || r.asset_type || 'Dwelling / Asset',
          status: 'VACATED',
        }));
      }
    } catch {
      // In-memory fallback if view not populated
    }
    return [];
  }

  async supersedeRecord(
    possessionId: string,
    newRecordData: Partial<PossessionRecordEntity>,
    reason?: string,
    tx?: TxClient
  ): Promise<PossessionRecordEntity> {
    const client = this.getDb(tx);
    const old = await this.findById(possessionId);
    if (!old) {
      throw new Error(`Record ${possessionId} not found for supersession`);
    }

    const created = await this.createRecord({
      ...newRecordData,
      proposal_id: old.proposal_id,
      schedule_ids: newRecordData.schedule_ids || old.schedule_ids,
      status: 'AWAITING_DISPATCH',
      entry_by: newRecordData.entry_by || 'system_supersede',
    }, tx);

    await client.record.update({
      where: { possession_id: old.possession_id },
      data: {
        superseded_by: created.possession_id,
      },
    });

    return created;
  }

  async findPlotsWithAcquisitionDetails(proposalId: string): Promise<any[]> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: {
        proposal_id: true,
        proposal_no: true,
        acq_mode_id: true,
        deed_reg_dt: true,
        deed_reg_no: true,
      },
    });

    const plots = await db.plot_schedule.findMany({
      where: { proposal_id: proposalId },
      select: {
        schedule_id: true,
        plot_no: true,
        mouza_lgd: true,
        jl_no: true,
        to_be_acquired_area: true,
        acq_status: true,
        poss_status: true,
        poss_remarks: true,
        total_poss_area: true,
        total_ror_area: true,
        previously_purchased_area: true,
      },
      orderBy: { schedule_id: 'asc' },
    });

    // Check award status for this proposal
    const awardRecord = await db.compensation_payroll.findFirst({
      where: { proposal_id: proposalId, state: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED },
    }).catch(() => null);

    // Check disbursement status
    const paymentRecord = await db.order.findFirst({
      where: {
        proposal_id: proposalId,
        status: {
          in: [
            disbursementConfig.orderStatuses.EXECUTED,
            disbursementConfig.orderStatuses.RECONCILED,
            'PAID',
            disbursementConfig.orderStatuses.SETTLED,
          ],
        },
      },
    }).catch(() => null);

    // Check grievances
    const activeGrievanceCount = await db.grievance.count({
      where: {
        capa_status: { in: ['OPEN', 'IN_REVIEW'] },
        OR: [{ related_id: proposalId }, { related_type: 'proposal', related_id: proposalId }],
      },
    }).catch(() => 0);

    const modeId = Number(proposal?.acq_mode_id || 0);

    return plots.map((p) => {
      const isDirectPurchase = modeId === ACQ_MODE_ID.DIRECT_PURCHASE;
      const isRfctlarr = modeId === ACQ_MODE_ID.RFCTLARR;

      // Settlement status evaluation
      const hasDeed = Boolean(proposal?.deed_reg_no || proposal?.deed_reg_dt);
      const isPaid = Boolean(paymentRecord);
      const isAwarded = Boolean(awardRecord);

      let settlementStatus = 'PENDING';
      let settlementDetails = '';

      if (isDirectPurchase) {
        if (hasDeed && isPaid) {
          settlementStatus = 'SETTLED';
          settlementDetails = `Deed: ${proposal?.deed_reg_no || 'Registered'} | Payment: PAID`;
        } else if (hasDeed) {
          settlementStatus = 'PAYMENT_PENDING';
          settlementDetails = `Deed: ${proposal?.deed_reg_no || 'Registered'} | Payment Pending`;
        } else {
          settlementStatus = 'DEED_MISSING';
          settlementDetails = 'Registered sale deed not recorded';
        }
      } else if (isRfctlarr) {
        if (isAwarded && isPaid) {
          settlementStatus = 'SETTLED';
          settlementDetails = 'Award Published & Compensation Deposited';
        } else if (isAwarded) {
          settlementStatus = 'PAYMENT_PENDING';
          settlementDetails = 'Award Published | Payment Deposit Pending';
        } else {
          settlementStatus = 'AWARD_PENDING';
          settlementDetails = 'Section 16/23 Award Pending';
        }
      } else {
        settlementStatus = p.poss_status === 'TAKEN' ? 'POSSESSED' : 'STATUTORY_VESTED';
        settlementDetails = 'CBA Statutory Vesting (Sec 10/11)';
      }

      return {
        schedule_id: p.schedule_id.toString(),
        plot_no: p.plot_no,
        mouza: `Mouza LGD: ${p.mouza_lgd}${p.jl_no ? ` (JL ${p.jl_no})` : ''}`,
        area_acres: Number(p.to_be_acquired_area || 0),
        total_ror_area: Number(p.total_ror_area || 0),
        poss_status: p.poss_status || 'PENDING',
        poss_remarks: p.poss_remarks || '',
        total_poss_area: p.total_poss_area ? Number(p.total_poss_area) : null,
        settlement_status: settlementStatus,
        settlement_details: settlementDetails,
        has_deed: hasDeed,
        deed_no: proposal?.deed_reg_no || null,
        is_paid: isPaid,
        is_awarded: isAwarded,
        active_grievances: activeGrievanceCount,
      };
    });
  }

  async findCbaParentProposals(): Promise<any[]> {
    const proposals = await db.acq_proposal.findMany({
      where: {
        acq_mode_id: ACQ_MODE_ID.CBA, // CBA Act
        del_ts: null,
      },
      select: {
        proposal_id: true,
        proposal_no: true,
        proj_cd: true,
        mine_cd: true,
        area_cd: true,
        purpose_justification: true,
        proposal_type: true,
        plot_schedule: {
          select: {
            schedule_id: true,
            plot_no: true,
            to_be_acquired_area: true,
            poss_status: true,
            poss_proposal_id: true,
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
      take: 50,
    });

    return proposals.map((p) => {
      const pendingPlots = p.plot_schedule.filter((s) => s.poss_status !== 'TAKEN');
      return {
        proposal_id: p.proposal_id,
        proposal_no: p.proposal_no,
        proj_cd: p.proj_cd,
        mine_cd: p.mine_cd,
        area_cd: p.area_cd,
        title: p.purpose_justification,
        proposal_type: (p as any).proposal_type || 'STANDARD_LAP',
        total_plots: p.plot_schedule.length,
        pending_plots_count: pendingPlots.length,
        plots: p.plot_schedule.map((s) => ({
          schedule_id: s.schedule_id.toString(),
          plot_no: s.plot_no,
          area_acres: Number(s.to_be_acquired_area || 0),
          poss_status: s.poss_status || 'PENDING',
          already_in_proposal: Boolean(s.poss_proposal_id),
        })),
      };
    });
  }

  async executeDirectPossession(input: DirectPossessionInput, tx?: TxClient): Promise<PossessionRecordEntity> {
    const epochTs = nowEpoch();
    const possessionId = `POSS-DIR-${input.proposal_id.slice(0, 8)}-${randomUUID().slice(0, 8)}`;

    // Standing structures check
    const standing = (input.structure_check || []).filter((s) => s.status === 'STANDING');
    if (standing.length > 0) {
      throw new Error(`Cannot execute possession: ${standing.length} structure(s) remain STANDING. Statutory rules require vacant land.`);
    }

    const numericScheduleIds = input.schedule_ids.map((id: any) => BigInt(id));
    const handoverType = input.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE ? 'SYMBOLIC' : 'PHYSICAL';
    const gpsTrace: GpsPoint[] = input.boundary_demarcation?.gps_trace ?? [];

    // Evaluate geofence dynamically when GPS coordinates are provided (never hardcode true)
    let geofenceValid = false;
    if (gpsTrace.length > 0) {
      const projectBoundary = await this.findProjectBoundaryByProposalId(input.proposal_id);
      if (projectBoundary) {
        geofenceValid = await this.validateGeofence(gpsTrace, projectBoundary);
      }
    }

    const pillars: PillarCoordinate[] = gpsTrace.map((pt, idx) => ({
      pillar_id: pt.pillar_name || `P-${String(idx + 1).padStart(2, '0')}`,
      sequence_no: idx + 1,
      latitude: pt.lat,
      longitude: pt.lon,
      accuracy_meters: pt.accuracy_m ?? 1.0,
      status: 'INSTALLED_INTACT',
    }));

    const closureErrorMeters =
      pillars.length >= 3
        ? BoundaryDemarcationService.verifyPillarSequence(pillars).closureErrorMeters
        : null;

    const runInTx = async (client: any): Promise<PossessionRecordEntity> => {
      // Insert Possession Record in SIGNED_LOCKED status;
      // BR-33 sole-writer PostgreSQL trigger possession.on_possession_locked() atomically
      // sets acquisition.plot_schedule.poss_status = 'TAKEN' and stamps locked_ts.
      const created = await client.record.create({
        data: {
          possession_id: possessionId,
          proposal_id: input.proposal_id,
          schedule_ids: numericScheduleIds,
          handover_type: handoverType,
          pillars: pillars as object,
          closure_error_meters: closureErrorMeters,
          deed_reference: input.deed_reference ?? null,
          collector_memo_no: input.disbursement_reference ?? null,
          gps_trace: gpsTrace as object,
          geofence_valid: geofenceValid,
          photo_file_ids: [],
          structure_check: (input.structure_check as object) || [],
          freeze_diff: {},
          form_iv_instance_id: null,
          manager_signed: true,
          manager_signed_by: input.manager_signature_text,
          manager_signed_ts: epochTs,
          collector_signed: Boolean(input.collector_signed),
          collector_signed_name: input.collector_signed_name ?? null,
          collector_signed_designation: input.collector_signed_designation ?? null,
          collector_signed_date: input.collector_signed_date ? new Date(input.collector_signed_date) : null,
          collector_proof_file_id: input.collector_proof_file_id ?? null,
          seller_acknowledged: Boolean(input.seller_acknowledged),
          seller_signed_name: input.seller_signed_name ?? null,
          seller_signed_date: input.seller_signed_date ? new Date(input.seller_signed_date) : null,
          seller_proof_file_id: input.seller_proof_file_id ?? null,
          status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
          taken_by: input.officer_user_id || input.manager_signature_text || 'MINE_MANAGER',
          taken_ts: epochTs,
          locked_ts: epochTs,
          client_ts: epochTs,
          entry_by: input.officer_user_id || 'system',
        },
      });

      // Re-fetch record and affected plot_schedule rows after DB trigger fires
      const refreshed =
        typeof client.record?.findUnique === 'function'
          ? await client.record.findUnique({ where: { possession_id: created.possession_id } })
          : null;
      if (typeof client.plot_schedule?.findMany === 'function') {
        await client.plot_schedule.findMany({
          where: { schedule_id: { in: numericScheduleIds } },
          select: { schedule_id: true, poss_status: true },
        });
      }

      return this.mapRecord(refreshed ?? created);
    };

    if (tx) {
          return runInTx(this.getDb(tx));
        }
        return db.$transaction(async (innerTx: any) => runInTx(innerTx));
      }

  async createCbaPossessionProposal(
    input: CreateCbaPossessionProposalInput,
    tx?: TxClient
  ): Promise<CbaPossessionProposalResult> {
    const epochTs = nowEpoch();

    const runInTx = async (client: any): Promise<CbaPossessionProposalResult> => {
      const parent = await client.acq_proposal.findUnique({
        where: { proposal_id: input.parent_proposal_id },
        select: {
          proposal_id: true,
          proj_cd: true,
          mine_cd: true,
          area_cd: true,
          acq_mode_id: true,
        },
      });

      if (!parent) {
        throw new Error(`Parent acquisition proposal ${input.parent_proposal_id} not found`);
      }

      if (Number(parent.acq_mode_id) !== ACQ_MODE_ID.CBA) {
        throw new Error(
          'CBA possession proposals are strictly permitted for CBA Act 1957 (Mode 1) proposals'
        );
      }

      // Fetch selected plots belonging to this parent proposal
      const numericIds = input.schedule_ids.map((id: any) => BigInt(id));
      const plots = await client.plot_schedule.findMany({
        where: {
          schedule_id: { in: numericIds },
          proposal_id: input.parent_proposal_id,
        },
        select: {
          schedule_id: true,
          plot_no: true,
          to_be_acquired_area: true,
          poss_status: true,
          acq_status: true,
        },
      });

      if (!plots || plots.length === 0) {
        throw new Error('No valid plot schedules found under parent acquisition proposal');
      }

      const takenOrDropped = plots.filter(
        (p: any) => p.poss_status === 'TAKEN' || p.acq_status === 'DROPPED'
      );
      if (takenOrDropped.length > 0) {
        throw new Error(
          `Cannot schedule ${takenOrDropped.length} plot(s) already possessed (TAKEN) or DROPPED`
        );
      }

      // Decimal precision sum for total_area
      const totalAreaDec = plots.reduce(
        (acc: Decimal, p: any) => acc.plus(new Decimal(p.to_be_acquired_area?.toString() || '0')),
        new Decimal(0)
      );
      const totalArea = totalAreaDec.toDecimalPlaces(4).toNumber();

      // Atomic PP/<projCd>/<seq> reference allocation matching ^PP/[A-Za-z0-9_-]+/[0-9]{4,}$
      const rawProjCd = String(input.proj_cd || parent.proj_cd || 'PROJ').trim();
      const sanitizedProjCd = rawProjCd.replace(/[^A-Za-z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'PROJ';
      const refPrefix = `PP/${sanitizedProjCd}/`;

      const existingProposals = await client.possession_proposal.findMany({
        where: { poss_proposal_ref: { startsWith: refPrefix } },
        select: { poss_proposal_ref: true },
      });

      let maxSeq = 0;
      for (const existing of existingProposals) {
        const match = String(existing.poss_proposal_ref).match(/\/([0-9]+)$/);
        if (match) {
          const seqVal = Number.parseInt(match[1], 10);
          if (seqVal > maxSeq) maxSeq = seqVal;
        }
      }
      const possProposalRef = `${refPrefix}${String(maxSeq + 1).padStart(4, '0')}`;

      // 1. Insert canonical CBA Possession Proposal into possession.possession_proposal
      const createdProposal = await client.possession_proposal.create({
        data: {
          proposal_id: input.parent_proposal_id,
          poss_proposal_ref: possProposalRef,
          schedule_ids: numericIds,
          total_area: totalArea,
          status: 'DRAFT',
          remarks: input.purpose_justification,
          entry_by: input.officer_name || 'SYSTEM',
          entry_ts: epochTs,
        },
      });

      // 2. Create initial linked possession.record in AWAITING_DISPATCH inside the same transaction
      const possessionId = `POSS-${input.parent_proposal_id.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
      const createdRecord = await client.record.create({
        data: {
          possession_id: possessionId,
          proposal_id: input.parent_proposal_id,
          poss_proposal_id: createdProposal.poss_proposal_id,
          schedule_ids: numericIds,
          handover_type: 'PHYSICAL',
          pillars: [],
          gps_trace: [],
          geofence_valid: false,
          photo_file_ids: [],
          structure_check: [],
          freeze_diff: {},
          manager_signed: false,
          collector_signed: false,
          status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
          taken_by: input.officer_name || 'SYSTEM',
          taken_ts: epochTs,
          client_ts: epochTs,
          entry_by: input.officer_name || 'SYSTEM',
          entry_ts: epochTs,
        },
      });

      // 3. Link non-TAKEN plot schedules to this possession proposal (BR-33: never write poss_status = 'TAKEN')
      await client.plot_schedule.updateMany({
        where: {
          schedule_id: { in: numericIds },
          poss_status: { not: 'TAKEN' },
        },
        data: {
          poss_proposal_id: createdProposal.poss_proposal_id,
          poss_remarks: `Scheduled under CBA Possession Proposal ${possProposalRef}`,
        },
      });

      return {
        poss_proposal_id: createdProposal.poss_proposal_id,
        poss_proposal_ref: createdProposal.poss_proposal_ref,
        proposal_id: input.parent_proposal_id,
        proposal_no: createdProposal.poss_proposal_ref,
        possession_id: createdRecord.possession_id,
        status: createdRecord.status,
        total_area: totalArea,
        schedule_ids: numericIds,
        record: this.mapRecord(createdRecord),
      };
    };

    if (tx) {
          return runInTx(this.getDb(tx));
        }
        return db.$transaction(async (innerTx: any) => runInTx(innerTx));
      }

  async countCbaChecklistRules(): Promise<number> {
    return db.checklist_requirement_rule.count({
      where: {
        module_code: MODULE_CODES.POSSESSION,
        chk_code: { startsWith: 'POSSESSION_CBA_CHK_' },
        is_active: true,
      },
    });
  }

  async getCbaChecklist(proposalId: string): Promise<any[]> {
    const context = await db.checklist_entity_context.findUnique({
      where: {
        checkable_type_checkable_id: {
          checkable_type: 'possession_proposal',
          checkable_id: proposalId,
        },
      },
    });

    if (context?.context_data && (context.context_data as any).items) {
      return (context.context_data as any).items;
    }

    return [
      {
        chk_code: 'CBA_SEC_9_GAZETTE',
        title: 'CBA Section 9 Gazette Notification',
        description: 'Declaration of acquisition published in Gazette of India under Section 9 of CBA Act 1957',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_SEC_10_VESTING',
        title: 'CBA Section 10 Statutory Vesting',
        description: 'Confirmation that land and mineral rights vest absolutely in Central Government free from all encumbrances',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_SEC_11_DIRECTIVE',
        title: 'CBA Section 11 Central Govt Directive',
        description: 'Order from Ministry of Coal / Central Govt directing vesting of land/rights in Coal India / Subsidiary (ECL)',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_SEC_12_NOTICE',
        title: 'CBA Section 12 Statutory 30-Day Notice',
        description: 'Statutory 30-day notice to land occupants / raiyats to deliver peaceful possession served and expired',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_REVENUE_DEMARCATION',
        title: 'Revenue DemarcATION & Joint Inspection',
        description: 'Joint on-ground boundary demarcation conducted with District Revenue Authorities, SDM, and Kanungo',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_COLLIERY_PILLARS',
        title: 'Mining Boundary Demarcation Pillars',
        description: 'Permanent concrete boundary pillars erected at all perimeter points with WGS84 GPS coordinate validation',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_PAF_RES_DEMOLITION',
        title: 'PAF Structure Demolition & Vacation',
        description: 'Verification that all Project Affected Families have relocated and dwelling structures are demolished (0 standing)',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_FOREST_CLEARANCE',
        title: 'Forest & MoEFCC Stage-II Clearance',
        description: 'MoEFCC Stage-II clearance verified for any forest parcels included in the mining schedule',
        is_mandatory: false,
        status: 'NOT_APPLICABLE',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
      {
        chk_code: 'CBA_LEGAL_CLEARANCE',
        title: 'Legal & Dispute Clearance (Zero Injunctions)',
        description: 'Confirmation from Legal Cell of zero High Court / Civil Court injunctions, stay orders, or pending title suits',
        is_mandatory: true,
        status: 'PENDING',
        document_reference: null,
        document_date: null,
        remarks: null,
      },
    ];
  }

  async updateCbaChecklistItem(input: VerifyCbaChecklistItemInput, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx);
    const existing = await this.getCbaChecklist(input.proposal_id);

    const updated = existing.map((item) => {
      if (item.chk_code === input.chk_code) {
        return {
          ...item,
          status: input.status,
          document_reference: input.document_reference || item.document_reference,
          document_date: input.document_date || item.document_date,
          remarks: input.remarks || item.remarks,
          verified_by: input.verified_by || 'OFFICER',
          verified_at: new Date().toISOString(),
        };
      }
      return item;
    });

    await client.checklist_entity_context.upsert({
      where: {
        checkable_type_checkable_id: {
          checkable_type: 'possession_proposal',
          checkable_id: input.proposal_id,
        },
      },
      update: {
        context_data: { items: updated },
        updt_by: input.verified_by || 'OFFICER',
      },
      create: {
        checkable_type: 'possession_proposal',
        checkable_id: input.proposal_id,
        context_data: { items: updated },
        entry_by: input.verified_by || 'OFFICER',
        updt_by: input.verified_by || 'OFFICER',
      },
    });

    return updated;
  }

}
