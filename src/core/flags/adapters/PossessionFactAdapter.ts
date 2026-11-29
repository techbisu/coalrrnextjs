import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { PrismaPossessionRepository } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository';
import { db } from '@/lib/db';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function safeDbCall<T>(invoke: () => any, fallback: T): Promise<T> {
  try {
    const res = await Promise.resolve(invoke());
    return res ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * PossessionFactAdapter
 *
 * Resolves authoritative domain data, derived facts, and statutory parameters
 * for Physical Possession records (`possession_record`) by either `possession_id`,
 * `poss_proposal_id`, or parent `proposal_id` UUID.
 */
export class PossessionFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD;

  private async findPossessionRecord(entityId: string): Promise<any | null> {
    const isUuid = UUID_RE.test(entityId);

    // 1. Primary lookup by possession_id (or poss_proposal_id / proposal_id if UUID)
    if (typeof (db as any)?.$queryRaw === 'function') {
      const byPossIdRows = await safeDbCall<any[]>(
        () => db.$queryRaw<any[]>`
          SELECT
            pr.possession_id,
            pr.poss_proposal_id,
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
        `,
        []
      );

      if (Array.isArray(byPossIdRows) && byPossIdRows.length > 0) {
        return byPossIdRows[0];
      }

      if (isUuid) {
        const byUuidRows = await safeDbCall<any[]>(
          () => db.$queryRaw<any[]>`
            SELECT
              pr.possession_id,
              pr.poss_proposal_id,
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
            WHERE (pr.poss_proposal_id = ${entityId}::uuid OR pr.proposal_id = ${entityId}::uuid)
              AND pr.superseded_by IS NULL
            ORDER BY pr.entry_ts DESC
            LIMIT 1;
          `,
          []
        );

        if (Array.isArray(byUuidRows) && byUuidRows.length > 0) {
          return byUuidRows[0];
        }
      }
    }

    // 2. Typed Prisma fallback (for unit tests or environments without $queryRaw)
    if (typeof (db as any)?.record?.findFirst === 'function') {
      const byPossId = await safeDbCall<any | null>(
        () =>
          (db as any).record.findFirst({
            where: { possession_id: entityId, superseded_by: null },
            include: { acq_proposal: { select: { acq_mode_id: true } } },
          }),
        null
      );

      if (byPossId) {
        return {
          ...byPossId,
          photo_count: Array.isArray(byPossId.photo_file_ids)
            ? byPossId.photo_file_ids.length
            : 0,
          acq_mode_id: byPossId.acq_proposal?.acq_mode_id,
        };
      }

      if (isUuid) {
        const byUuid = await safeDbCall<any | null>(
          () =>
            (db as any).record.findFirst({
              where: {
                superseded_by: null,
                OR: [{ poss_proposal_id: entityId }, { proposal_id: entityId }],
              },
              orderBy: { entry_ts: 'desc' },
              include: { acq_proposal: { select: { acq_mode_id: true } } },
            }),
          null
        );

        if (byUuid) {
          return {
            ...byUuid,
            photo_count: Array.isArray(byUuid.photo_file_ids)
              ? byUuid.photo_file_ids.length
              : 0,
            acq_mode_id: byUuid.acq_proposal?.acq_mode_id,
          };
        }
      }
    }

    return null;
  }

  private async resolveProposalAndScheduleFallback(
    entityId: string,
    knownProposalId?: string | null
  ): Promise<{ proposal: any | null; possProposal: any | null }> {
    if (!UUID_RE.test(entityId) && !knownProposalId) {
      return { proposal: null, possProposal: null };
    }

    let possProposal: any = null;
    if (
      UUID_RE.test(entityId) &&
      typeof (db as any)?.possession_proposal?.findUnique === 'function'
    ) {
      possProposal = await safeDbCall<any | null>(
        () =>
          (db as any).possession_proposal.findUnique({
            where: { poss_proposal_id: entityId },
            select: {
              poss_proposal_id: true,
              proposal_id: true,
              poss_proposal_ref: true,
              schedule_ids: true,
              status: true,
            },
          }),
        null
      );
    }

    const targetProposalId = possProposal?.proposal_id ?? knownProposalId ?? entityId;
    let proposal: any = null;
    if (
      targetProposalId &&
      UUID_RE.test(targetProposalId) &&
      typeof (db as any)?.acq_proposal?.findUnique === 'function'
    ) {
      proposal = await safeDbCall<any | null>(
        () =>
          (db as any).acq_proposal.findUnique({
            where: { proposal_id: targetProposalId },
            select: {
              proposal_id: true,
              proposal_no: true,
              proj_cd: true,
              acq_mode_id: true,
              gazette_s11_dt: true,
              deed_reg_dt: true,
            },
          }),
        null
      );
    }

    return { proposal, possProposal };
  }

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    if (!entityId || typeof entityId !== 'string') {
      return {};
    }

    const r = await this.findPossessionRecord(entityId);
    const { proposal, possProposal } = await this.resolveProposalAndScheduleFallback(
      r?.poss_proposal_id || r?.proposal_id || entityId,
      r?.proposal_id ?? null
    );

    const proposalId: string | null =
      r?.proposal_id || possProposal?.proposal_id || proposal?.proposal_id || null;

    if (!r && !proposalId) {
      return {};
    }

    const structureCheck = Array.isArray(r?.structure_check)
      ? r.structure_check
      : typeof r?.structure_check === 'string'
      ? JSON.parse(r.structure_check)
      : [];

    const standingStructures = structureCheck.filter(
      (s: any) => s.status === 'STANDING'
    );
    const structuresCleared =
      structureCheck.length > 0 && standingStructures.length === 0;

    // Check authoritative unlock gate for parent proposal
    let gate: Record<string, any> = {};
    if (proposalId) {
      let gateRows: any[] = [];
      let rawGateErrored = false;

      if (typeof (db as any)?.$queryRaw === 'function') {
        try {
          const res = await Promise.resolve(
            db.$queryRaw<any[]>`
              SELECT * FROM possession.check_unlock_gate(${proposalId}::uuid);
            `
          );
          if (Array.isArray(res)) {
            gateRows = res;
          } else if (res == null) {
            rawGateErrored = true;
          }
        } catch {
          rawGateErrored = true;
          gateRows = [];
        }
      } else {
        rawGateErrored = true;
      }

      if (gateRows.length > 0) {
        gate = gateRows[0];
      } else if (rawGateErrored) {
        const repoGate = await safeDbCall<any | null>(
          () => new PrismaPossessionRepository().checkUnlockGate(proposalId),
          null
        );
        if (repoGate) {
          gate = repoGate;
        }
      }
    }

    const scheduleIds: any[] = Array.isArray(r?.schedule_ids)
      ? r.schedule_ids
      : Array.isArray(possProposal?.schedule_ids)
      ? possProposal.schedule_ids
      : [];

    let scheduleCount = scheduleIds.length;
    if (scheduleCount === 0 && proposalId && typeof (db as any)?.plot_schedule?.count === 'function') {
      const counted = await safeDbCall<number>(
        () => (db as any).plot_schedule.count({ where: { proposal_id: proposalId } }),
        0
      );
      scheduleCount = Number(counted) || 0;
    }

    const resolvedAcqModeId =
      r?.acq_mode_id != null
        ? Number(r.acq_mode_id)
        : proposal?.acq_mode_id != null
        ? Number(proposal.acq_mode_id)
        : gate.acq_mode_id != null
        ? Number(gate.acq_mode_id)
        : undefined;

    const blockers = Array.isArray(gate.blockers) ? gate.blockers : [];
    const activeEncroachmentCount = Number(gate.active_encroachment_count ?? 0);
    const hasEncroachmentBlocker = blockers.includes('ACTIVE_ENCROACHMENT_PRESENT');
    const effectiveEncroachmentCount =
      activeEncroachmentCount > 0
        ? activeEncroachmentCount
        : hasEncroachmentBlocker
        ? 1
        : 0;
    const noActiveEncroachments = effectiveEncroachmentCount === 0;

    const s11Notified = Boolean(
      gate.s11_notified !== undefined ? gate.s11_notified : proposal?.gazette_s11_dt
    );
    const awardPublished = Boolean(gate.award_published);
    const windowCleared = Boolean(gate.window_cleared);
    const activeGrievanceCount = Number(gate.active_grievance_count ?? 0);
    const freezeBaselineCaptured = Boolean(gate.freeze_baseline_captured);
    const formIiVerified = Boolean(r?.form_ii_instance_id || gate.form_ii_verified);
    const isFormIiiCleared = Boolean(
      awardPublished && windowCleared && activeGrievanceCount === 0
    );
    const rrPaymentCleared =
      gate.rr_payment_cleared !== undefined ? Boolean(gate.rr_payment_cleared) : true;
    const deedExecuted = Boolean(
      gate.deed_executed !== undefined ? gate.deed_executed : proposal?.deed_reg_dt
    );
    const paymentRecorded = Boolean(gate.payment_recorded);
    const status =
      r?.status || WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH;

    return {
      possession_id: r?.possession_id ?? null,
      poss_proposal_id: r?.poss_proposal_id ?? possProposal?.poss_proposal_id ?? null,
      proposal_id: proposalId,
      status,
      state: status,
      current_state: status,
      stage: status,
      overall_status: status,
      acq_mode_id: resolvedAcqModeId,
      acq_mode: resolvedAcqModeId,
      acqModeId: resolvedAcqModeId,
      schedule_count: scheduleCount,
      has_plots: scheduleCount > 0,
      is_geofence_valid: Boolean(r?.geofence_valid),
      is_signed_locked: status === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
      is_incomplete: status === WORKFLOW_STATES.POSSESSION.INCOMPLETE,
      is_rejected: status === WORKFLOW_STATES.POSSESSION.REJECTED,
      manager_signed: Boolean(r?.manager_signed),
      collector_signed: Boolean(r?.collector_signed),
      collector_signature_recorded: Boolean(r?.collector_signed),
      has_form_ii: formIiVerified,
      form_ii_verified: formIiVerified,
      is_form_ii_verified: formIiVerified,
      is_form_iii_cleared: isFormIiiCleared,
      is_window_clear: windowCleared,
      has_form_iv: Boolean(r?.form_iv_instance_id),
      is_form_iv_signed_locked: status === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
      structures_cleared: structuresCleared,
      standing_structures_count: standingStructures.length,
      photo_count: Number(r?.photo_count || 0),
      // Unlock gate facts
      can_dispatch: Boolean(gate.can_dispatch),
      s11_notified: s11Notified,
      award_published: awardPublished,
      window_cleared: windowCleared,
      active_grievance_count: activeGrievanceCount,
      active_grievances_count: activeGrievanceCount,
      has_open_grievances: activeGrievanceCount > 0,
      active_encroachment_count: effectiveEncroachmentCount,
      no_active_encroachments: noActiveEncroachments,
      freeze_baseline_captured: freezeBaselineCaptured,
      rr_payment_cleared: rrPaymentCleared,
      deed_executed: deedExecuted,
      payment_recorded: paymentRecorded,
      blockers,
    };
  }
}
