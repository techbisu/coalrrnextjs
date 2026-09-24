import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { db } from '@/lib/db';

/**
 * PossessionFactAdapter
 *
 * Resolves authoritative domain data, derived facts, and statutory parameters
 * for Physical Possession records (possession_record).
 * Primary key `entityId` is the `possession_id` string.
 */
export class PossessionFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD;

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    // Read from possession.record or use raw query for robustness
    const rows = await db.$queryRaw<any[]>`
      SELECT
        pr.possession_id,
        pr.proposal_id,
        pr.schedule_ids,
        pr.claim_id,
        pr.geofence_valid,
        pr.status,
        pr.manager_signed,
        pr.collector_signed,
        pr.locked_ts,
        pr.form_ii_instance_id,
        pr.form_iv_instance_id,
        pr.structure_check,
        pr.freeze_diff,
        array_length(pr.photo_file_ids, 1) as photo_count,
        ap.acq_mode_id
      FROM possession.record pr
      LEFT JOIN acquisition.acq_proposal ap ON pr.proposal_id = ap.proposal_id
      WHERE pr.possession_id = ${entityId}
        AND pr.superseded_by IS NULL
      LIMIT 1;
    `.catch(() => [] as any[]);

    if (!rows.length) {
      return {};
    }

    const r = rows[0];
    const structureCheck = Array.isArray(r.structure_check)
      ? r.structure_check
      : typeof r.structure_check === 'string'
      ? JSON.parse(r.structure_check)
      : [];

    const standingStructures = structureCheck.filter((s: any) => s.status === 'STANDING');
    const structuresCleared = structureCheck.length > 0 && standingStructures.length === 0;

    // Check unlock gate for the parent proposal
    const gateRows = await db.$queryRaw<any[]>`
      SELECT * FROM possession.check_unlock_gate(${r.proposal_id}::uuid);
    `.catch(() => [] as any[]);

    const gate = gateRows[0] || {};

    return {
      possession_id: r.possession_id,
      proposal_id: r.proposal_id,
      status: r.status,
      acq_mode_id: r.acq_mode_id ? Number(r.acq_mode_id) : undefined,
      is_geofence_valid: Boolean(r.geofence_valid),
      is_signed_locked: r.status === 'SIGNED_LOCKED',
      is_incomplete: r.status === 'INCOMPLETE',
      is_rejected: r.status === 'REJECTED',
      manager_signed: Boolean(r.manager_signed),
      collector_signed: Boolean(r.collector_signed),
      collector_signature_recorded: Boolean(r.collector_signed),
      has_form_ii: Boolean(r.form_ii_instance_id),
      is_form_ii_verified: Boolean(r.form_ii_instance_id),
      is_form_iii_cleared: Boolean(gate.window_cleared && Number(gate.active_grievance_count || 0) === 0),
      is_window_clear: Boolean(gate.window_cleared),
      has_form_iv: Boolean(r.form_iv_instance_id),
      is_form_iv_signed_locked: r.status === 'SIGNED_LOCKED',
      structures_cleared: structuresCleared,
      standing_structures_count: standingStructures.length,
      photo_count: Number(r.photo_count || 0),
      // Unlock gate facts
      can_dispatch: Boolean(gate.can_dispatch),
      award_published: Boolean(gate.award_published),
      window_cleared: Boolean(gate.window_cleared),
      active_grievance_count: Number(gate.active_grievance_count || 0),
      active_grievances_count: Number(gate.active_grievance_count || 0),
      has_open_grievances: Number(gate.active_grievance_count || 0) > 0,
      deed_executed: Boolean(gate.deed_executed),
      blockers: Array.isArray(gate.blockers) ? gate.blockers : [],
    };
  }
}
