import { db } from '@/lib/db';
import type { TxClient } from '@/core/database/ITransactionManager';
import {
  IPossessionRepository,
  UnlockGateStatus,
  PossessionStatusSummary,
  PossessionRecordEntity,
} from '@/modules/possession/interfaces/IPossessionRepository';
import { GpsPoint } from '@/shared/schemas/possession.schema';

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
  async checkUnlockGate(proposalId: string): Promise<UnlockGateStatus> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT * FROM possession.check_unlock_gate(${proposalId}::uuid);
      `;

      if (!rows || rows.length === 0) {
        return {
          can_dispatch: false,
          acq_mode_id: 1,
          mode_name: 'Unknown',
          award_published: false,
          window_cleared: false,
          active_grievance_count: 0,
          deed_executed: false,
          payment_recorded: false,
          s11_notified: false,
          blockers: ['PROPOSAL_NOT_FOUND'],
        };
      }

      const r = rows[0];
      return {
        can_dispatch: Boolean(r.can_dispatch),
        acq_mode_id: Number(r.acq_mode_id || 1),
        mode_name: String(r.mode_name || ''),
        award_published: Boolean(r.award_published),
        window_cleared: Boolean(r.window_cleared),
        active_grievance_count: Number(r.active_grievance_count || 0),
        deed_executed: Boolean(r.deed_executed),
        payment_recorded: Boolean(r.payment_recorded),
        s11_notified: Boolean(r.s11_notified),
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

    if (!proposal) {
      return {
        can_dispatch: false,
        acq_mode_id: 1,
        mode_name: 'Unknown',
        award_published: false,
        window_cleared: false,
        active_grievance_count: 0,
        deed_executed: false,
        payment_recorded: false,
        s11_notified: false,
        blockers: ['PROPOSAL_NOT_FOUND'],
      };
    }

    const modeId = Number(proposal.acq_mode_id || 1);
    const s11Notified = Boolean(proposal.gazette_s11_dt);
    const deedExecuted = Boolean(proposal.deed_reg_dt);

    // M4 award check in payroll schema
    const awardRecord = await db.compensation_payroll.findFirst({
      where: {
        proposal_id: proposalId,
        state: 'AwardPublished',
      },
    }).catch(() => null);
    const awardPublished = Boolean(awardRecord);

    // Public window check (claims schema)
    const windowClaim = await db.form_i_claim.findFirst({
      where: {
        proposal_id: proposalId,
        transparency_window_ends_at: { gt: new Date() },
      },
    }).catch(() => null);
    const windowCleared = !windowClaim;

    // Active grievances check (claims schema)
    const activeGrievanceCount = await db.grievance.count({
      where: {
        capa_status: { in: ['OPEN', 'IN_REVIEW'] },
        OR: [
          { related_type: 'proposal', related_id: proposalId },
          { related_id: proposalId },
        ],
      },
    }).catch(() => 0);

    // M8 payment check in disbursement schema
    const paymentRecord = await db.order.findFirst({
      where: {
        proposal_id: proposalId,
        status: { in: ['EXECUTED', 'RECONCILED', 'PAID'] },
      },
    }).catch(() => null);
    const paymentRecorded = Boolean(paymentRecord);

    // Stage-II Forest Clearance in edx schema
    const forestStage2 = await db.exchange.findFirst({
      where: {
        entity_id: proposalId,
        exchange_type: { in: ['FCA_STAGE_II', 'FOREST_STAGE2'] },
        outcome_code: 'APPROVED',
      },
    }).catch(() => null);

    const blockers: string[] = [];

    if (modeId === 1 || modeId === 2) {
      if (!awardPublished) blockers.push('AWARD_NOT_PUBLISHED');
      if (!windowCleared) blockers.push('PUBLIC_WINDOW_OPEN');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
    } else if (modeId === 6) {
      if (!deedExecuted) blockers.push('DEED_NOT_EXECUTED');
      if (!paymentRecorded) blockers.push('DISBURSEMENT_NOT_RECORDED');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
    } else if (modeId === 3 || modeId === 4) {
      if (!deedExecuted) blockers.push('CONVEYANCE_NOT_EXECUTED');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
    } else if (modeId === 5) {
      if (!deedExecuted) blockers.push('CONVEYANCE_NOT_EXECUTED');
      if (!forestStage2) blockers.push('STAGE_II_FOREST_CLEARANCE_PENDING');
      if (activeGrievanceCount > 0) blockers.push('ACTIVE_GRIEVANCE_PENDING');
    }

    const modeNames: Record<number, string> = {
      1: 'CBA (A&D) Act',
      2: 'RFCTLARR Act',
      3: 'Govt Transfer',
      4: 'Govt Lease',
      5: 'Forest Diversion',
      6: 'Direct Purchase',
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

  async findById(possessionId: string): Promise<PossessionRecordEntity | null> {
    const r = await db.record.findUnique({
      where: { possession_id: possessionId },
    });

    if (!r) return null;

    return {
      ...r,
      schedule_ids: r.schedule_ids as bigint[],
      gps_trace: r.gps_trace as any,
      structure_check: (r.structure_check as any) || [],
      freeze_diff: (r.freeze_diff as any) || {},
    };
  }

  async findByProposalId(proposalId: string): Promise<PossessionRecordEntity[]> {
    const records = await db.record.findMany({
      where: { proposal_id: proposalId, superseded_by: null },
      orderBy: { entry_ts: 'desc' },
    });

    return records.map((r) => ({
      ...r,
      schedule_ids: r.schedule_ids as bigint[],
      gps_trace: r.gps_trace as any,
      structure_check: (r.structure_check as any) || [],
      freeze_diff: (r.freeze_diff as any) || {},
    }));
  }

  private getDb(tx?: TxClient): any {
    if (tx) return tx as any;
    return db as any;
  }

  async createRecord(record: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity> {
    const client = this.getDb(tx);
    const created = await client.record.create({
      data: {
        possession_id: record.possession_id!,
        proposal_id: record.proposal_id!,
        schedule_ids: record.schedule_ids || [],
        claim_id: record.claim_id,
        gps_trace: (record.gps_trace as any) || [],
        geofence_valid: record.geofence_valid ?? false,
        photo_file_ids: record.photo_file_ids || [],
        structure_check: (record.structure_check as any) || [],
        freeze_diff: (record.freeze_diff as any) || {},
        form_ii_instance_id: record.form_ii_instance_id,
        form_iv_instance_id: record.form_iv_instance_id,
        manager_signed: record.manager_signed ?? false,
        collector_signed: record.collector_signed ?? false,
        status: record.status || 'AWAITING_DISPATCH',
        device_id: record.device_id,
        client_ts: record.client_ts || BigInt(Math.floor(Date.now() / 1000)),
        taken_by: record.taken_by || 'system',
        taken_ts: record.taken_ts || BigInt(Math.floor(Date.now() / 1000)),
        entry_by: record.entry_by || 'system',
      },
    });

    if (record.form_iii_publication_id) {
      await client.$executeRaw`
        UPDATE possession.record
        SET form_iii_publication_id = ${record.form_iii_publication_id}::uuid
        WHERE possession_id = ${created.possession_id};
      `.catch(() => null);
    }

    return {
      ...created,
      form_iii_publication_id: record.form_iii_publication_id || null,
      schedule_ids: created.schedule_ids as bigint[],
      gps_trace: created.gps_trace as any,
      structure_check: (created.structure_check as any) || [],
      freeze_diff: (created.freeze_diff as any) || {},
    };
  }

  async updateRecord(possessionId: string, data: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity> {
    const client = this.getDb(tx);
    const updated = await client.record.update({
      where: { possession_id: possessionId },
      data: {
        ...(data.geofence_valid !== undefined ? { geofence_valid: data.geofence_valid } : {}),
        ...(data.status ? { status: data.status } : {}),
        ...(data.gps_trace ? { gps_trace: data.gps_trace as any } : {}),
        ...(data.photo_file_ids ? { photo_file_ids: data.photo_file_ids } : {}),
        ...(data.structure_check ? { structure_check: data.structure_check as any } : {}),
        ...(data.freeze_diff ? { freeze_diff: data.freeze_diff as any } : {}),
        ...(data.form_ii_instance_id ? { form_ii_instance_id: data.form_ii_instance_id } : {}),
        ...(data.form_iv_instance_id ? { form_iv_instance_id: data.form_iv_instance_id } : {}),
        ...(data.manager_signed !== undefined ? { manager_signed: data.manager_signed } : {}),
        ...(data.manager_signed_by ? { manager_signed_by: data.manager_signed_by } : {}),
        ...(data.manager_signed_ts ? { manager_signed_ts: data.manager_signed_ts } : {}),
        ...(data.collector_signed !== undefined ? { collector_signed: data.collector_signed } : {}),
        ...(data.collector_signed_by ? { collector_signed_by: data.collector_signed_by } : {}),
        ...(data.collector_signed_name ? { collector_signed_name: data.collector_signed_name } : {}),
        ...(data.collector_signed_designation ? { collector_signed_designation: data.collector_signed_designation } : {}),
        ...(data.collector_signed_date ? { collector_signed_date: data.collector_signed_date } : {}),
        ...(data.collector_proof_file_id ? { collector_proof_file_id: data.collector_proof_file_id } : {}),
        ...(data.locked_ts ? { locked_ts: data.locked_ts } : {}),
        ...(data.rejection_reason ? { rejection_reason: data.rejection_reason } : {}),
        ...(data.incomplete_reason ? { incomplete_reason: data.incomplete_reason } : {}),
        ...(data.follow_up_date ? { follow_up_date: data.follow_up_date } : {}),
        updt_by: data.updt_by || 'system',
        updt_ts: BigInt(Math.floor(Date.now() / 1000)),
      },
    });

    return {
      ...updated,
      schedule_ids: updated.schedule_ids as bigint[],
      gps_trace: updated.gps_trace as any,
      structure_check: (updated.structure_check as any) || [],
      freeze_diff: (updated.freeze_diff as any) || {},
    };
  }

  async findPlotSchedulesByIds(scheduleIds: bigint[]): Promise<any[]> {
    return db.plot_schedule.findMany({
      where: {
        schedule_id: { in: scheduleIds },
      },
    });
  }

  async findProjectBoundaryByProposalId(proposalId: string): Promise<string | null> {
    const rows = await db.$queryRaw<any[]>`
      SELECT p.boundary::text as boundary
      FROM master.project p
      JOIN acquisition.acq_proposal ap ON ap.proj_cd = p.proj_cd
      WHERE ap.proposal_id = ${proposalId}::uuid
      LIMIT 1;
    `.catch(() => [] as any[]);

    return rows[0]?.boundary || null;
  }

  async validateGeofence(gpsTrace: GpsPoint[], projectBoundaryGeoJson: string): Promise<boolean> {
    if (!gpsTrace || gpsTrace.length === 0 || !projectBoundaryGeoJson) {
      return false;
    }

    try {
      const rows = await db.$queryRaw<any[]>`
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

  async findMobileDevice(deviceId: string): Promise<{ device_id: string; public_key: string | null; status: string } | null> {
    return db.mobile_device.findUnique({
      where: { device_id: deviceId },
      select: { device_id: true, public_key: true, status: true },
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
        applied_ts: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
  }

  async checkFreezeDiff(proposalId: string, structures: any[]): Promise<{ total: number; matched: number; flagged: number; details: any }> {
    try {
      const rows = await db.$queryRaw<any[]>`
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

    const freeze = await db.satellite_freeze.findFirst({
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

  async findM3FormIiInstance(proposalId: string): Promise<{ id: string; status: string; form_data?: any } | null> {
    const doc = await db.document_instance.findFirst({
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

  async findM3FormIiiPublication(proposalId: string): Promise<{ id: string; is_window_clear: boolean; publication_date?: Date | null; expiry_date?: Date | null } | null> {
    try {
      const rows = await db.$queryRaw<any[]>`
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

  async findProposalAcqMode(proposalId: string): Promise<number | null> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: { acq_mode_id: true },
    });
    return proposal?.acq_mode_id != null ? Number(proposal.acq_mode_id) : null;
  }

  async hasPattaClaims(proposalId: string): Promise<boolean> {
    try {
      // 1. Check if any share register entry linked to this proposal's plot schedule is PATTA_HOLDER
      const shareRows = await db.$queryRaw<any[]>`
        SELECT 1 FROM claims.share_register sr
        JOIN acquisition.plot_schedule ps ON ps.schedule_id = sr.schedule_id
        WHERE ps.proposal_id = ${proposalId}::uuid
          AND UPPER(COALESCE(sr.owner_type, '')) = 'PATTA_HOLDER'
        LIMIT 1;
      `.catch(() => [] as any[]);
      if (shareRows && shareRows.length > 0) return true;

      // 2. Check if any plot schedule in this proposal has PATTA land type
      const plotRows = await db.$queryRaw<any[]>`
        SELECT 1 FROM acquisition.plot_schedule ps
        JOIN acquisition.plot_schedule_land_type pslt ON pslt.schedule_id = ps.schedule_id
        JOIN master.land_type lt ON lt.landt_id = pslt.landt_id
        WHERE ps.proposal_id = ${proposalId}::uuid
          AND (UPPER(COALESCE(lt.type_name, '')) LIKE '%PATTA%' OR UPPER(COALESCE(lt.category, '')) = 'PATTA')
        LIMIT 1;
      `.catch(() => [] as any[]);
      if (plotRows && plotRows.length > 0) return true;

      // 3. Check public.form_i_claim strictly constrained to this proposal's plot schedule
      const publicClaimRows = await db.$queryRaw<any[]>`
        SELECT 1 FROM public.form_i_claim fic
        WHERE fic.plot_id IN (
          SELECT schedule_id::text FROM acquisition.plot_schedule WHERE proposal_id = ${proposalId}::uuid
        )
        AND (
          UPPER(COALESCE(fic.claim_type, '')) LIKE '%PATTA%'
          OR UPPER(COALESCE(fic.owner_type, '')) = 'PATTA_HOLDER'
          OR UPPER(COALESCE(fic.ownership_source, '')) LIKE '%PATTA%'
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
}
