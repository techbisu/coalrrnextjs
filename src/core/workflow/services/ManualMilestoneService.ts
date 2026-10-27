/**
 * ManualMilestoneService — DB-driven milestone dependency enforcement.
 *
 * CHANGED: milestone sequence rules are now read from `milestone_definition`
 * and `milestone_dependency` tables, NOT from the hardcoded milestoneConfig.
 * Adding a new module's milestones now only requires DB inserts — zero code changes.
 */
import { Result, Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { Audit } from '@/core/audit/services/AuditService'
import { getMilestoneHook } from '../interfaces/IWorkflowMilestoneHook'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, WORKFLOW_CODES, resolveWorkflowCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'

export interface RecordMilestoneDTO {
  entity_type: string;
  entity_id: string;
  milestone_type: string;
  authority?: string;
  reference_no?: string;
  milestone_date: Date;
  outcome: string;
  remarks?: string;
  proof_document_id?: string;
  user_id: string;
}

export class ManualMilestoneService {
  /**
   * Record a milestone. Enforces prerequisite dependencies from `milestone_dependency` table.
   */
  async recordMilestone(data: RecordMilestoneDTO): Promise<Result<any>> {
    try {
      const canonicalType = normalizeCheckableEntityType(data.entity_type)

      // ── DB-driven dependency check ──────────────────────────────────────
      // Find the milestone definition matching this milestone_type
      const milestoneDef = await db.milestone_definition.findFirst({
        where: { milestone_code: data.milestone_type, is_active: true },
        include: {
          milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: {
            include: {
              milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition: true
            }
          }
        }
      })

      if (milestoneDef) {
        const deps = milestoneDef.milestone_dependency_milestone_dependency_milestone_idTomilestone_definition
        const requiredDeps = deps.filter((d: any) => d.is_required)

        if (requiredDeps.length > 0) {
          // Fetch completed milestones for this entity
          const existingHistory = await this.getHistory(canonicalType, data.entity_id)
          const existingTypes = new Set(
            existingHistory.isSuccess
              ? existingHistory.value.map((m: any) => m.milestone_type)
              : []
          )

          const missing = requiredDeps.filter(
            (dep: any) => !existingTypes.has(
              dep.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.milestone_code
            )
          )

          if (missing.length > 0) {
            const missingLabels = missing
              .map((d: any) => d.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.name)
              .join(', ')
            return Fail(
              `Cannot record ${milestoneDef.name}. Missing prerequisite milestones: ${missingLabels}`
            )
          }
        }
      } else {
        // Fail-closed: no definition seeded for this milestone_type. Dependency
        // enforcement cannot be verified, so refuse the record instead of
        // silently allowing it (milestone chronology is statutory).
        return Fail(
          `Milestone '${data.milestone_type}' is not defined in milestone_definition. ` +
          `Seed the definition before recording.`
        )
      }

      // ── Persist ─────────────────────────────────────────────────────────
      const milestone = await db.manual_milestone.create({
        data: {
          entity_type: canonicalType,
          entity_id: data.entity_id,
          milestone_type: data.milestone_type,
          authority_name: data.authority,
          reference_no: data.reference_no,
          sent_at: data.milestone_date,
          received_at: data.milestone_date,
          outcome: data.outcome,
          remarks: data.remarks,
          document_id: data.proof_document_id,
          entry_by: data.user_id,
        }
      })

      Audit.logCustomAction({
        activity: `[MILESTONE_RECORDED] on MANUAL_MILESTONE (${milestone?.id ?? 'created'}) | ${JSON.stringify({ milestone: data.milestone_type, entity: data.entity_id, outcome: data.outcome })}`,
        userId: data.user_id || 'system'
      }).catch(console.error)

      // Dispatch event to WorkflowReactionService (decoupled)
      const { workflowReactionService } = await import('./WorkflowReactionService')
      workflowReactionService.handleEvent('milestone_recorded', {
        entityType: canonicalType,
        entityId: data.entity_id,
        data: {
          milestone_code: data.milestone_type,
          outcome: data.outcome,
          user_id: data.user_id,
        },
      }).catch(err => console.error('WorkflowReaction error:', err))

      // Dispatch ACQUISITION_NOTIFIED fork event for statutory declaration/execution milestones
      if (['SEC_9_NOTIFIED', 'SEC_19_NOTIFIED', 'RFT_S19_NOTIFIED', 'DEED_EXECUTED', 'DP_DEED_EXECUTED'].includes(data.milestone_type)) {
        await EventBus.publish({
          event_name: 'ACQUISITION_NOTIFIED',
          module: MODULE_CODES.LAND_SCHEDULE,
          entity_id: data.entity_id,
          user_id: data.user_id,
          data: {
            proposalId: data.entity_id,
            milestoneCode: data.milestone_type,
            actor: data.user_id || 'system',
          },
        }).catch(err => console.error('[ManualMilestoneService] Failed to publish ACQUISITION_NOTIFIED:', err))
      }

      // ── Auto-complete matching MILESTONE workflow tasks ──────────────────
      // This unblocks Section 4/7/9/11 phases and other milestone-gated transitions.
      // Dependency-inverted: the domain module registers its hook at the composition
      // boundary — core never imports domain services directly.
      try {
        const hook = getMilestoneHook(canonicalType) || getMilestoneHook(data.entity_type)
        if (hook) {
          const actorId = parseInt(String(data.user_id), 10)
          if (Number.isFinite(actorId) && actorId > 0) {
            await hook.onMilestoneRecorded(data.entity_id, data.milestone_type, actorId)
          } else {
            console.warn('[ManualMilestoneService] Skipping milestone task auto-complete: invalid user_id', data.user_id)
          }
        }
      } catch (hookErr) {
        console.error('[ManualMilestoneService] onMilestoneRecorded hook error:', hookErr);
      }

      return Ok(milestone)
    } catch (e: any) {
      console.error('ManualMilestoneService.recordMilestone error:', e)
      return Fail(e.message)
    }
  }

  async getHistory(entityType: string, entityId: string): Promise<Result<any[]>> {
    try {
      const canonicalType = normalizeCheckableEntityType(entityType)
      const targetTypes = Array.from(new Set([canonicalType, entityType]))
      const records = await db.manual_milestone.findMany({
        where: { entity_type: { in: targetTypes }, entity_id: entityId },
        orderBy: { sent_at: 'asc' }
      })
      return Ok(records)
    } catch (e: any) {
      console.error('ManualMilestoneService.getHistory error:', e)
      return Fail(e.message)
    }
  }

  /**
   * Load milestone definitions for a module from the DB.
   * Returns ordered list with dependency info for UI rendering.
   */
  async getDefinitionsForModule(
    moduleCode: string,
    entityType?: string,
    acqModeId?: number | string
  ): Promise<Result<any[]>> {
    try {
      let resolvedCode = moduleCode

      // If an explicit acq_mode_id is provided, resolve directly to canonical WORKFLOW_CODES constant
      if (acqModeId) {
        resolvedCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acqModeId)
      } else if (moduleCode.startsWith('LAND_SCHEDULE_') && !Object.values(WORKFLOW_CODES).includes(moduleCode as any)) {
        const suffix = moduleCode.replace(/^LAND_SCHEDULE_/, '')
        try {
          resolvedCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, suffix)
        } catch {
          // Keep as-is
        }
      }

      const targetCodes = new Set<string>([resolvedCode])

      // Only when base generic 'LAND_SCHEDULE' is requested without a specific acquisition mode,
      // include all mode-wise machines as a fallback union
      if (resolvedCode === MODULE_CODES.LAND_SCHEDULE || resolvedCode === 'LAND_SCHEDULE' || resolvedCode === 'LAND') {
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_CBA)
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_DP)
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR)
      }

      // In M2 land acquisition, proposal and land schedule represent the same domain entity
      let entityFilter: any = undefined
      if (entityType) {
        try {
          const canonical = normalizeCheckableEntityType(entityType)
          if (canonical === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
            entityFilter = { in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'acq_proposal'] }
          } else {
            entityFilter = { in: Array.from(new Set([canonical, entityType])) }
          }
        } catch {
          entityFilter = entityType
        }
      }

      const defs = await db.milestone_definition.findMany({
        where: {
          module_code: { in: Array.from(targetCodes) },
          is_active: true,
          ...(entityFilter ? { entity_type: entityFilter } : {})
        },
        include: {
          milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: {
            include: {
              milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition: {
                select: { milestone_code: true, name: true }
              }
            }
          }
        },
        orderBy: { entry_ts: 'asc' }
      })

      const mapped = defs.map((d: any) => ({
        id: d.milestone_code,
        label: d.name,
        description: d.description,
        module_code: d.module_code,
        entity_type: d.entity_type,
        requires: d.milestone_dependency_milestone_dependency_milestone_idTomilestone_definition
          .filter((dep: any) => dep.is_required && dep.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition)
          .map((dep: any) => dep.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.milestone_code),
      }))

      return Ok(mapped)
    } catch (e: any) {
      console.error('ManualMilestoneService.getDefinitionsForModule error:', e)
      return Fail(e.message)
    }
  }

  async getMilestones(entityType: string, entityId: string): Promise<Result<any[]>> {
    try {
      const entityFilter = (entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE || entityType === 'proposal' || entityType === 'acq_proposal')
        ? { in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'proposal', 'acq_proposal'] }
        : entityType

      const milestones = await db.manual_milestone.findMany({
        where: { entity_type: entityFilter, entity_id: entityId },
        orderBy: { sent_at: 'desc' }
      })

      const formattedMilestones = milestones.map(m => ({
        id: m.id,
        milestone_type: m.milestone_type,
        authority: m.authority_name,
        reference_no: m.reference_no,
        milestone_date: m.sent_at
          ? m.sent_at.toISOString()
          : (m.received_at
            ? m.received_at.toISOString()
            : new Date(Number(m.entry_ts || 0) * 1000).toISOString()),
        outcome: m.outcome,
        remarks: m.remarks,
        document_id: m.document_id,
        entry_ts: m.entry_ts.toISOString(),
        entry_by: m.entry_by || 'system'
      }))

      return Ok(formattedMilestones)
    } catch (e: any) {
      console.error('ManualMilestoneService.getMilestones error:', e)
      return Fail(e.message)
    }
  }

  async updateMilestone(entityId: string, milestoneId: string, data: {
    milestone_type?: string;
    authority?: string;
    reference_no?: string;
    outcome?: string;
    remarks?: string;
    document_id?: string;
  }): Promise<Result<any>> {
    try {
      const existing = await db.manual_milestone.findUnique({
        where: { id: milestoneId }
      })

      if (!existing || existing.entity_id !== entityId) {
        return Fail('Milestone not found')
      }

      const updated = await db.manual_milestone.update({
        where: { id: milestoneId },
        data: {
          milestone_type: data.milestone_type || existing.milestone_type,
          authority_name: data.authority !== undefined ? data.authority : existing.authority_name,
          reference_no: data.reference_no !== undefined ? data.reference_no : existing.reference_no,
          outcome: data.outcome || existing.outcome,
          remarks: data.remarks !== undefined ? data.remarks : existing.remarks,
          document_id: data.document_id !== undefined ? data.document_id : existing.document_id,
          updt_ts: new Date()
        }
      })

      return Ok(updated)
    } catch (e: any) {
      console.error('ManualMilestoneService.updateMilestone error:', e)
      return Fail(e.message)
    }
  }

  async deleteMilestone(entityId: string, milestoneId: string): Promise<Result<boolean>> {
    try {
      const existing = await db.manual_milestone.findUnique({
        where: { id: milestoneId }
      })

      if (!existing || existing.entity_id !== entityId) {
        return Fail('Milestone not found')
      }

      await db.manual_milestone.delete({
        where: { id: milestoneId }
      })

      return Ok(true)
    } catch (e: any) {
      console.error('ManualMilestoneService.deleteMilestone error:', e)
      return Fail(e.message)
    }
  }
}

export const manualMilestoneService = new ManualMilestoneService()
