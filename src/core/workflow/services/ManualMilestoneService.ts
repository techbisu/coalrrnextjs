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
import {
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
  WORKFLOW_CODES,
  resolveWorkflowCode,
  normalizeCheckableEntityType,
  normalizeModuleCode,
} from '@/core/config/module-codes.config'
import { isPrivileged } from '@/core/authorization/privilege'
import { FLOWS } from '../spine/registry'
import { nowEpoch } from '@/shared/utils/epoch'

export const MILESTONE_STATUS = {
  PENDING: 'PENDING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
} as const

export type MilestoneStatus = (typeof MILESTONE_STATUS)[keyof typeof MILESTONE_STATUS]

export interface RecordMilestoneDTO {
  entity_type: string;
  entity_id: string;
  milestone_type: string;
  authority?: string;
  reference_no?: string;
  milestone_date?: Date;
  outcome?: string;
  remarks?: string;
  proof_document_id?: string;
  user_id: string;
}

export interface StartMilestoneDTO {
  entity_type: string;
  entity_id: string;
  milestone_type: string;
  authority?: string;
  reference_no?: string;
  dispatch_date?: Date;
  remarks?: string;
  user_id: string;
}

export interface CompleteMilestoneDTO {
  entity_type: string;
  entity_id: string;
  milestone_type: string;
  authority?: string;
  reference_no?: string;
  completion_date?: Date;
  outcome?: string;
  remarks?: string;
  proof_document_id?: string;
  user_id: string;
}

export class ManualMilestoneService {
  /**
   * Validate that the actor has working desk claim on the workflow process
   * associated with the entity before allowing milestone add/edit/delete (BR-30).
   *
   * Invariants:
   * 1. System actions (actorUserId === 'system' or 'system-cron') and privileged users bypass desk claim checks.
   * 2. If no active workflow process exists for the entity, allow (unmanaged / non-spine).
   * 3. If process is terminal (is_terminal or state is Published/Rejected/Closed/Archived), block.
   * 4. If process is unclaimed (claimed_by === null), block (must claim to desk first).
   * 5. If process is claimed by another user (claimed_by !== actorUserId), block (only claimant can modify).
   * 6. If claimed by actorUserId, allow.
   */
  async validateWorkflowClaim(
    entityType: string,
    entityId: string,
    actorUserId?: string | number,
    user?: any
  ): Promise<Result<boolean>> {
    try {
      // 1. Privileged users or system background jobs bypass desk claim checks
      if (actorUserId === 'system' || actorUserId === 'system-cron') {
        return Ok(true)
      }
      if (user && isPrivileged(user)) {
        return Ok(true)
      }

      // 2. Fail closed if Prisma db.process is unavailable (D12)
      if (!db || typeof (db as any).process?.findFirst !== 'function') {
        return Fail('Process repository unavailable for workflow claim validation')
      }

      const canonicalType = normalizeCheckableEntityType(entityType)
      const targetTypes = Array.from(
        new Set([
          canonicalType,
          entityType,
          ...(canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
            ? ['acq_proposal', 'proposal']
            : []),
        ])
      )

      // Query the latest process for this entity
      const proc = await (db as any).process.findFirst({
        where: {
          entity_type: { in: targetTypes },
          entity_id: entityId,
        },
        orderBy: { created_at: 'desc' },
      })

      // If no workflow process exists, entity is not gated by a workflow engine
      if (!proc) {
        return Ok(true)
      }

      // 3. Check for terminal process state
      const stateUpper = String(proc.state || '').toUpperCase()
      const isTerminal =
        Boolean(proc.is_terminal) ||
        ['PUBLISHED', 'REJECTED', 'CLOSED', 'ARCHIVED'].includes(stateUpper)

      if (isTerminal) {
        return Fail(
          `Workflow process is in terminal state (${proc.state}). Milestones cannot be added, edited, or deleted.`
        )
      }

      // 4. Check if workflow process is unclaimed
      if (proc.claimed_by === null || proc.claimed_by === undefined) {
        return Fail(
          'Workflow process is not claimed. You must claim the workflow to your desk before adding, editing, or deleting milestones.'
        )
      }

      // 5. Check if claimed by another officer
      const actorIdNum = Number(actorUserId)
      if (!Number.isFinite(actorIdNum)) {
        return Fail(
          'A valid authenticated user ID is required to perform milestone operations on a claimed workflow process.'
        )
      }
      if (Number(proc.claimed_by) !== actorIdNum) {
        return Fail(
          `Workflow process is claimed by Officer #${proc.claimed_by}. Only the claimant can add, edit, or delete milestones.`
        )
      }

      // 6. Claim verified
      return Ok(true)
    } catch (err: any) {
      console.error('[ManualMilestoneService.validateWorkflowClaim] error:', err)
      return Fail(err.message ?? 'Failed to validate workflow claim')
    }
  }

  /**
   * Resolve candidate module_code values for milestone_definition lookup (D9 / M59).
   * M59 partitioned milestone_definition out of generic 'LAND_SCHEDULE' into
   * 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_CBA', and 'LAND_SCHEDULE_RFCTLARR'.
   */
  private async resolveLookupModuleCodes(
    canonicalType: string,
    entityId: string
  ): Promise<string[]> {
    if (canonicalType !== CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      return [normalizeModuleCode(canonicalType)]
    }

    let flowCode: string | undefined
    try {
      if (db && typeof (db as any).process?.findFirst === 'function') {
        const proc = await (db as any).process.findFirst({
          where: {
            entity_type: { in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'acq_proposal', 'proposal'] },
            entity_id: entityId,
          },
          orderBy: { created_at: 'desc' },
          select: { flow_code: true },
        })
        if (typeof proc?.flow_code === 'string' && proc.flow_code.trim().length > 0) {
          flowCode = proc.flow_code.trim()
        }
      }
    } catch {
      // Safe fallback when process lookup is unavailable
    }

    const candidates = [
      flowCode,
      WORKFLOW_CODES.LAND_SCHEDULE_DP,
      WORKFLOW_CODES.LAND_SCHEDULE_CBA,
      WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
      MODULE_CODES.LAND_SCHEDULE,
    ].filter((c): c is string => typeof c === 'string' && c.trim().length > 0)

    return Array.from(new Set(candidates))
  }

  /**
   * Look up an active milestone_definition row across ordered candidate module codes,
   * prioritizing the entity's active workflow machine while supporting shared apex sanctions
   * (CMD_SANCTION, BOARD_SANCTION, OTHER_MILESTONE) across land machines.
   */
  private async findMilestoneDefinition(
    canonicalType: string,
    entityId: string,
    milestoneCode: string
  ): Promise<{ definition: any | null; moduleCode: string }> {
    const candidateModuleCodes = await this.resolveLookupModuleCodes(canonicalType, entityId)
    const includeDeps = {
      milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: {
        include: {
          milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition: true,
        },
      },
    }

    for (const candidateCode of candidateModuleCodes) {
      const found = await db.milestone_definition.findFirst({
        where: {
          milestone_code: milestoneCode,
          module_code: candidateCode,
          is_active: true,
        },
        include: includeDeps,
      })
      if (found) {
        return { definition: found, moduleCode: found.module_code || candidateCode }
      }
    }

    return {
      definition: null,
      moduleCode: candidateModuleCodes[0] || normalizeModuleCode(canonicalType),
    }
  }

  /**
   * Start a milestone (transitions to IN_PROGRESS, records dispatch memo & date).
   */
  async startMilestone(data: StartMilestoneDTO, user?: any): Promise<Result<any>> {
    try {
      const claimCheck = await this.validateWorkflowClaim(
        data.entity_type,
        data.entity_id,
        data.user_id,
        user
      )
      if (!claimCheck.isSuccess) {
        return Fail(claimCheck.error)
      }

      const canonicalType = normalizeCheckableEntityType(data.entity_type)

      // ── DB-driven dependency check (partitioned machine module codes) ───
      const { definition: milestoneDef } = await this.findMilestoneDefinition(
        canonicalType,
        data.entity_id,
        data.milestone_type
      )

      if (milestoneDef) {
        const deps = milestoneDef.milestone_dependency_milestone_dependency_milestone_idTomilestone_definition
        const requiredDeps = deps.filter((d: any) => d.is_required)

        if (requiredDeps.length > 0) {
          const existingHistory = await this.getHistory(canonicalType, data.entity_id)
          const existingCompletedTypes = new Set(
            existingHistory.isSuccess
              ? existingHistory.value
                .filter((m: any) => m.outcome !== MILESTONE_STATUS.PENDING && m.outcome !== MILESTONE_STATUS.IN_PROGRESS)
                .map((m: any) => m.milestone_type)
              : []
          )

          const missing = requiredDeps.filter(
            (dep: any) => !existingCompletedTypes.has(
              dep.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.milestone_code
            )
          )

          if (missing.length > 0) {
            const missingLabels = missing
              .map((d: any) => d.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.name)
              .join(', ')
            return Fail(
              `Cannot start ${milestoneDef.name}. Missing prerequisite milestones: ${missingLabels}`
            )
          }
        }
      } else {
        return Fail(
          `Milestone '${data.milestone_type}' is not defined in milestone_definition. Seed the definition before starting.`
        )
      }

      // Check for existing record to update, or create new
      let milestone: any = null
      let existingRecord: any = null

      if (typeof (db as any).manual_milestone?.findFirst === 'function') {
        existingRecord = await db.manual_milestone.findFirst({
          where: {
            entity_type: { in: [canonicalType, data.entity_type] },
            entity_id: data.entity_id,
            milestone_type: data.milestone_type,
          },
          orderBy: { entry_ts: 'desc' }
        })
      }

      if (existingRecord && typeof (db as any).manual_milestone?.update === 'function') {
        milestone = await db.manual_milestone.update({
          where: { id: existingRecord.id },
          data: {
            authority_name: data.authority !== undefined ? data.authority : existingRecord.authority_name,
            reference_no: data.reference_no !== undefined ? data.reference_no : existingRecord.reference_no,
            sent_at: data.dispatch_date || new Date(),
            outcome: MILESTONE_STATUS.IN_PROGRESS,
            remarks: data.remarks !== undefined ? data.remarks : existingRecord.remarks,
            updt_ts: new Date(),
            updt_by: data.user_id,
          }
        })
      } else {
        milestone = await db.manual_milestone.create({
          data: {
            entity_type: canonicalType,
            entity_id: data.entity_id,
            milestone_type: data.milestone_type,
            authority_name: data.authority,
            reference_no: data.reference_no,
            sent_at: data.dispatch_date || new Date(),
            outcome: MILESTONE_STATUS.IN_PROGRESS,
            remarks: data.remarks,
            entry_by: data.user_id,
          }
        })
      }

      Audit.logCustomAction({
        activity: `[MILESTONE_STARTED] on MANUAL_MILESTONE (${milestone?.id ?? 'started'}) | ${JSON.stringify({ milestone: data.milestone_type, entity: data.entity_id, outcome: MILESTONE_STATUS.IN_PROGRESS, reference_no: data.reference_no })}`,
        userId: data.user_id || 'system'
      }).catch(console.error)

      return Ok(milestone)
    } catch (e: any) {
      console.error('ManualMilestoneService.startMilestone error:', e)
      return Fail(e.message)
    }
  }

  /**
   * Complete a milestone (records proof document, reference no, completion date, and triggers workflow progression).
   */
  async completeMilestone(data: CompleteMilestoneDTO, user?: any): Promise<Result<any>> {
    return this.recordMilestone({
      entity_type: data.entity_type,
      entity_id: data.entity_id,
      milestone_type: data.milestone_type,
      authority: data.authority,
      reference_no: data.reference_no,
      milestone_date: data.completion_date || new Date(),
      outcome: data.outcome || MILESTONE_STATUS.COMPLETED,
      remarks: data.remarks,
      proof_document_id: data.proof_document_id,
      user_id: data.user_id,
    }, user)
  }

  /**
   * Validate that the entity's current process state matches an eligible `from`
   * state for any transition edge declaring `requiredMilestone === milestoneType` (D10).
   */
  private async validateProcessStateForMilestone(
    entityType: string,
    entityId: string,
    milestoneType: string
  ): Promise<Result<boolean>> {
    if (!db || typeof (db as any).process?.findFirst !== 'function') {
      return Fail('Process repository unavailable for workflow state validation')
    }

    const canonicalType = normalizeCheckableEntityType(entityType)
    const targetTypes = Array.from(
      new Set([
        canonicalType,
        entityType,
        ...(canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
          ? ['acq_proposal', 'proposal']
          : []),
      ])
    )

    const proc = await (db as any).process.findFirst({
      where: {
        entity_type: { in: targetTypes },
        entity_id: entityId,
      },
      orderBy: { created_at: 'desc' },
    })

    if (!proc) {
      return Ok(true)
    }

    if (!proc.flow_code || typeof proc.flow_code !== 'string') {
      return Fail('FLOW_CODE_MISSING: Active workflow process is missing flow_code')
    }

    const flow = FLOWS[proc.flow_code]
    if (!flow) {
      return Ok(true)
    }

    const matchingEdges = flow.transitions.filter(
      (t) => t.requiredMilestone === milestoneType
    )
    if (matchingEdges.length === 0) {
      return Ok(true)
    }

    const matchesState = matchingEdges.some((t) => t.from === proc.state)
    if (!matchesState) {
      const expectedStates = Array.from(new Set(matchingEdges.map((t) => t.from)))
      return Fail(
        `INVALID_WORKFLOW_STATE: Milestone '${milestoneType}' cannot be recorded in state '${proc.state}'; expected state [${expectedStates.join(', ')}]`
      )
    }

    return Ok(true)
  }

  /**
   * Record a milestone. Enforces prerequisite dependencies from `milestone_dependency` table.
   */
  async recordMilestone(data: RecordMilestoneDTO, user?: any): Promise<Result<any>> {
    try {
      const claimCheck = await this.validateWorkflowClaim(
        data.entity_type,
        data.entity_id,
        data.user_id,
        user
      )
      if (!claimCheck.isSuccess) {
        return Fail(claimCheck.error)
      }

      // D11: Statutory gazette, deed, consideration payment, and mutation milestones must include proof_document_id
      const proofRequiredMilestones = new Set([
        'DP_DEED_EXECUTED',
        'SALE_DEED_REGISTRATION',
        'DP_COMPENSATION_PAID',
        'DP_MUTATION_COMPLETE',
        'MUTATION_COMPLETED',
        'RFT_MUTATION_COMPLETE',
      ])
      const requiresProofDoc =
        data.milestone_type.startsWith('SEC_') ||
        data.milestone_type.startsWith('SECTION_') ||
        data.milestone_type.startsWith('DEED_') ||
        data.milestone_type.startsWith('DP_DEED_') ||
        proofRequiredMilestones.has(data.milestone_type)
      if (
        requiresProofDoc &&
        (typeof data.proof_document_id !== 'string' || data.proof_document_id.trim().length === 0)
      ) {
        return Fail(
          `PROOF_DOCUMENT_REQUIRED: Proof document (proof_document_id) is required for statutory milestone '${data.milestone_type}'`
        )
      }

      const stateCheck = await this.validateProcessStateForMilestone(
        data.entity_type,
        data.entity_id,
        data.milestone_type
      )
      if (!stateCheck.isSuccess) {
        return Fail(stateCheck.error)
      }

      const canonicalType = normalizeCheckableEntityType(data.entity_type)

      // ── DB-driven dependency check (D9: machine-partitioned module_code lookup) ──
      const { definition: milestoneDef, moduleCode } = await this.findMilestoneDefinition(
        canonicalType,
        data.entity_id,
        data.milestone_type
      )

      if (milestoneDef) {
        const deps = milestoneDef.milestone_dependency_milestone_dependency_milestone_idTomilestone_definition
        const requiredDeps = deps.filter((d: any) => d.is_required)

        if (requiredDeps.length > 0) {
          // Fetch completed milestones for this entity
          const existingHistory = await this.getHistory(canonicalType, data.entity_id)
          const existingCompletedTypes = new Set(
            existingHistory.isSuccess
              ? existingHistory.value
                .filter((m: any) => m.outcome !== MILESTONE_STATUS.PENDING && m.outcome !== MILESTONE_STATUS.IN_PROGRESS)
                .map((m: any) => m.milestone_type)
              : []
          )

          const missing = requiredDeps.filter(
            (dep: any) => !existingCompletedTypes.has(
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

      const effectiveDate = data.milestone_date || new Date()
      const effectiveOutcome = data.outcome || MILESTONE_STATUS.COMPLETED

      const deedExecutionMilestones = new Set([
        'DP_DEED_EXECUTED',
        'DEED_EXECUTED',
        'SALE_DEED_REGISTRATION',
      ])
      const isDeedExecutionCompleted =
        canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE &&
        deedExecutionMilestones.has(data.milestone_type) &&
        effectiveOutcome === MILESTONE_STATUS.COMPLETED

      const trimmedDeedRef =
        typeof data.reference_no === 'string' ? data.reference_no.trim() : ''
      if (isDeedExecutionCompleted && trimmedDeedRef.length === 0) {
        return Fail(
          `DEED_REG_NO_REQUIRED: Registered sale deed number (reference_no) is required when completing statutory milestone '${data.milestone_type}'`
        )
      }

      const persistAndProgress = async (txClient: any, insideTx: boolean): Promise<any> => {
        let milestone: any = null
        let existingRecord: any = null

        if (typeof txClient.manual_milestone?.findFirst === 'function') {
          existingRecord = await txClient.manual_milestone.findFirst({
            where: {
              entity_type: { in: [canonicalType, data.entity_type] },
              entity_id: data.entity_id,
              milestone_type: data.milestone_type,
            },
            orderBy: { entry_ts: 'desc' }
          })
        }

        if (existingRecord && typeof txClient.manual_milestone?.update === 'function') {
          milestone = await txClient.manual_milestone.update({
            where: { id: existingRecord.id },
            data: {
              authority_name: data.authority !== undefined ? data.authority : existingRecord.authority_name,
              reference_no: data.reference_no !== undefined ? data.reference_no : existingRecord.reference_no,
              received_at: effectiveDate,
              outcome: effectiveOutcome,
              remarks: data.remarks !== undefined ? data.remarks : existingRecord.remarks,
              document_id: data.proof_document_id !== undefined ? data.proof_document_id : existingRecord.document_id,
              updt_ts: new Date(),
              updt_by: data.user_id,
            }
          })
        } else {
          milestone = await txClient.manual_milestone.create({
            data: {
              entity_type: canonicalType,
              entity_id: data.entity_id,
              milestone_type: data.milestone_type,
              authority_name: data.authority,
              reference_no: data.reference_no,
              sent_at: effectiveDate,
              received_at: effectiveDate,
              outcome: effectiveOutcome,
              remarks: data.remarks,
              document_id: data.proof_document_id,
              entry_by: data.user_id,
            }
          })
        }

        // ── Ensure milestone document maps to file_attachment table ──
        if (data.proof_document_id && txClient.file_attachment) {
          try {
            const existingAttachment = await txClient.file_attachment.findFirst({
              where: {
                file_id: data.proof_document_id,
                entity_type: canonicalType,
                entity_id: data.entity_id,
              },
            })
            if (!existingAttachment) {
              await txClient.file_attachment.create({
                data: {
                  file_attachment_id: data.proof_document_id,
                  file_id: data.proof_document_id,
                  entity_type: canonicalType,
                  entity_id: data.entity_id,
                  module: moduleCode,
                  attached_by: data.user_id,
                  entry_ts: new Date(),
                  updt_ts: new Date(),
                  entry_by: data.user_id,
                  updt_by: data.user_id,
                },
              })
            }
          } catch (attachErr) {
            console.error('[ManualMilestoneService] file_attachment creation failed:', attachErr)
          }
        }

        // Persist Direct Purchase sale deed registration atomically inside the same tx BEFORE
        // auto-progression invokes deedVerified, so DB state and unique constraint uq_acq_proposal_deed_reg_no are authoritative.
        if (isDeedExecutionCompleted) {
          if (typeof txClient.acq_proposal?.update !== 'function') {
            throw new Error(
              'DEED_PERSISTENCE_UNAVAILABLE: Unable to persist registered sale deed number on proposal'
            )
          }
          try {
            await txClient.acq_proposal.update({
              where: { proposal_id: data.entity_id },
              data: {
                deed_reg_no: trimmedDeedRef,
                deed_reg_dt: effectiveDate,
                updt_ts: nowEpoch(),
                updt_by: String(data.user_id || 'SYSTEM').slice(0, 20),
              },
            })
          } catch (deedErr: any) {
            const errCode = deedErr?.code
            const errMsg = String(deedErr?.message ?? '')
            if (errCode === 'P2002' || errMsg.includes('uq_acq_proposal_deed_reg_no')) {
              throw new Error(
                `DEED_REG_NO_ALREADY_REGISTERED: Sale deed registration number '${trimmedDeedRef}' is already registered on another proposal`
              )
            }
            throw deedErr
          }
        }

        // D13: Verify automatic workflow progression succeeds inside the transaction before finalizing COMPLETED
        const { proposalMilestoneProgressionService } = await import('./ProposalMilestoneProgressionService')
        if (proposalMilestoneProgressionService) {
          const progRes = await proposalMilestoneProgressionService.handleMilestoneCompleted({
            entityType: canonicalType,
            entityId: data.entity_id,
            milestoneType: data.milestone_type,
            referenceNo: data.reference_no,
            documentId: data.proof_document_id,
            userId: data.user_id,
            tx: insideTx ? txClient : undefined,
          })

          if (progRes && ((progRes as any).isFailure === true || (progRes as any).isSuccess === false)) {
            const errMsg = (progRes as any).error || 'Automatic workflow progression failed'
            if (!insideTx) {
              // Compensating rollback in non-transactional mock environments
              if (existingRecord && typeof txClient.manual_milestone?.update === 'function') {
                await txClient.manual_milestone.update({
                  where: { id: existingRecord.id },
                  data: { outcome: existingRecord.outcome },
                }).catch(() => {})
              } else if (milestone?.id && typeof txClient.manual_milestone?.delete === 'function') {
                await txClient.manual_milestone.delete({ where: { id: milestone.id } }).catch(() => {})
              }
            }
            throw new Error(errMsg)
          }
        }

        return milestone
      }

      // ── Persist & progress atomically (D13) ───────────────────────────────
      let milestone: any = null
      if (typeof (db as any).$transaction === 'function') {
        milestone = await (db as any).$transaction(async (tx: any) => {
          return await persistAndProgress(tx, true)
        })
      } else {
        milestone = await persistAndProgress(db, false)
      }

      Audit.logCustomAction({
        activity: `[MILESTONE_RECORDED] on MANUAL_MILESTONE (${milestone?.id ?? 'created'}) | ${JSON.stringify({ milestone: data.milestone_type, entity: data.entity_id, outcome: effectiveOutcome })}`,
        userId: data.user_id || 'system'
      }).catch(console.error)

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
      const SHARED_LAND_APEX_CODES = ['CMD_SANCTION', 'BOARD_SANCTION', 'OTHER_MILESTONE']
      const isSpecificLandMachine =
        resolvedCode === WORKFLOW_CODES.LAND_SCHEDULE_DP ||
        resolvedCode === WORKFLOW_CODES.LAND_SCHEDULE_CBA ||
        resolvedCode === WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR

      let moduleWhere: any
      if (resolvedCode === WORKFLOW_CODES.LAND_SCHEDULE_CBA) {
        moduleWhere = { module_code: { in: [WORKFLOW_CODES.LAND_SCHEDULE_CBA] } }
      } else if (isSpecificLandMachine) {
        // Scope strictly to the requested land machine + shared apex sanctions (no 23 CBA gazette bleed into DP/RFCTLARR)
        moduleWhere = {
          OR: [
            { module_code: resolvedCode },
            {
              module_code: { in: [WORKFLOW_CODES.LAND_SCHEDULE_CBA, MODULE_CODES.LAND_SCHEDULE] },
              milestone_code: { in: SHARED_LAND_APEX_CODES },
            },
          ],
        }
      } else if (resolvedCode === MODULE_CODES.LAND_SCHEDULE || resolvedCode === 'LAND') {
        // Union fallback ONLY when generic LAND_SCHEDULE without acqModeId is requested
        targetCodes.add(MODULE_CODES.LAND_SCHEDULE)
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_CBA)
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_DP)
        targetCodes.add(WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR)
        moduleWhere = { module_code: { in: Array.from(targetCodes) } }
      } else {
        moduleWhere = { module_code: { in: Array.from(targetCodes) } }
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
          ...moduleWhere,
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

      // Deduplicate by milestone_code, preferring exact machine matches over shared fallbacks
      const prioritizedDefs = [...defs].sort((a: any, b: any) => {
        const aExact = a.module_code === resolvedCode ? 0 : 1
        const bExact = b.module_code === resolvedCode ? 0 : 1
        return aExact - bExact
      })
      const seenCodes = new Set<string>()
      const uniqueDefs = prioritizedDefs.filter((d: any) => {
        if (seenCodes.has(d.milestone_code)) return false
        seenCodes.add(d.milestone_code)
        return true
      })

      const mapped = uniqueDefs.map((d: any) => ({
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
    user_id?: string;
  }, user?: any): Promise<Result<any>> {
    try {
      const existing = await db.manual_milestone.findUnique({
        where: { id: milestoneId }
      })

      if (!existing || existing.entity_id !== entityId) {
        return Fail('Milestone not found')
      }

      const claimCheck = await this.validateWorkflowClaim(
        existing.entity_type,
        entityId,
        data.user_id,
        user
      )
      if (!claimCheck.isSuccess) {
        return Fail(claimCheck.error)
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
          updt_ts: new Date(),
          updt_by: data.user_id,
        }
      })

      // ── Ensure updated milestone document maps to file_attachment table ──
      if (data.document_id && data.document_id !== existing.document_id) {
        try {
          const existingAttachment = await db.file_attachment.findFirst({
            where: {
              file_id: data.document_id,
              entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              entity_id: entityId,
            },
          })
          if (!existingAttachment) {
            await db.file_attachment.create({
              data: {
                file_attachment_id: data.document_id,
                file_id: data.document_id,
                entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entity_id: entityId,
                module: MODULE_CODES.LAND_SCHEDULE,
                attached_by: data.user_id || 'system',
                entry_ts: new Date(),
                updt_ts: new Date(),
                entry_by: data.user_id || 'system',
                updt_by: data.user_id || 'system',
              },
            })
          }
        } catch (attachErr) {
          console.error('[ManualMilestoneService.updateMilestone] file_attachment creation failed:', attachErr)
        }
      }

      return Ok(updated)
    } catch (e: any) {
      console.error('ManualMilestoneService.updateMilestone error:', e)
      return Fail(e.message)
    }
  }

  async deleteMilestone(entityId: string, milestoneId: string, actorUserId?: string | number, user?: any): Promise<Result<boolean>> {
    try {
      const existing = await db.manual_milestone.findUnique({
        where: { id: milestoneId }
      })
      if (!existing || existing.entity_id !== entityId) {
        return Fail('Milestone not found')
      }

      const claimCheck = await this.validateWorkflowClaim(
        existing.entity_type,
        entityId,
        actorUserId,
        user
      )
      if (!claimCheck.isSuccess) {
        return Fail(claimCheck.error)
      }

      // ── Clean up file_attachment entries for this milestone's document ──
      if (existing.document_id) {
        try {
          await db.file_attachment.deleteMany({
            where: {
              file_id: existing.document_id,
              entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              entity_id: entityId,
            },
          })
        } catch (attachErr) {
          console.error('[ManualMilestoneService.deleteMilestone] file_attachment cleanup failed:', attachErr)
        }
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
