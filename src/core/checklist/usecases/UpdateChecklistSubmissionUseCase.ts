import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import { Audit } from '@/core/audit/services/AuditService'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'
import { ChecklistIntegrityService } from '../services/ChecklistIntegrityService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { resolveActorPermissionNames } from '@/core/workflow/services/WorkflowTransitionAuthority'
import type { GetChecklistStatusUseCase } from './GetChecklistStatusUseCase'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { db } from '@/lib/db'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface UpdateChecklistSubmissionRequest {
  moduleCode: string;
  chk_id?: string;
  requirementId?: string;
  checkableType: string;
  checkableId: string;
  documentId?: string;
  userInput?: any;
  contextId?: string;
  respondentContext?: Record<string, unknown>;
  userId: string;
  user?: {
    roles?: string[];
    permissions?: string[];
  };
}

export class UpdateChecklistSubmissionUseCase implements IUseCase<UpdateChecklistSubmissionRequest, any> {
  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry,
    private getStatusUseCase?: GetChecklistStatusUseCase,
    private transactionManager?: ITransactionManager
  ) {}

  private async getTxManager(): Promise<ITransactionManager> {
    if (this.transactionManager) return this.transactionManager;
    if (process.env.NODE_ENV !== 'test') {
      try {
        const { Container } = await import('@/infrastructure/di/modules/core.di');
        if (Container?.transactionManager) return Container.transactionManager;
      } catch {}
      try {
        const { transactionManager } = await import('@/infrastructure/di/modules/transaction.di');
        if (transactionManager) return transactionManager;
      } catch {}
    }
    return {
      runInTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => fn(undefined as any)
    };
  }

  private async getStatusService(): Promise<GetChecklistStatusUseCase | undefined> {
    if (this.getStatusUseCase) return this.getStatusUseCase
    if (process.env.NODE_ENV === 'test') return undefined
    try {
      const { getChecklistStatusUseCase } = await import('@/infrastructure/di/modules/core.di')
      return getChecklistStatusUseCase
    } catch {
      return undefined
    }
  }

  async execute(req: UpdateChecklistSubmissionRequest): Promise<Result<any>> {
    try {
      const chkId = req.chk_id || req.requirementId;
      if (!chkId) {
        return Result.fail('chk_id is required');
      }

      // CR4 dossier seal: checklist submissions are whitelist dossier
      // artifacts — mutating them under an active seal breaks the seal.
      const sealGate = await sealDossierUseCase.assertMutationAllowed({
        checkableType: req.checkableType,
        checkableId: req.checkableId,
        mutation: 'checklist_submission',
      });
      if (sealGate.isFailure) return Result.fail(String(sealGate.error));

      // File Upload Virus Scan Gate (K17)
      if (req.documentId) {
        const file = this.repo.findFileRecord
          ? await this.repo.findFileRecord(req.documentId)
          : null;
        if (file && file.virus_scan_status !== 'clean') {
          return Result.fail('validation.virus_scan_pending_or_infected');
        }
      }

      // Statutory Scope Gate (BR-23)
      if (req.userId) {
        let userPrivileged = false
        if (req.user) {
          userPrivileged = isPrivileged(req.user)
        } else {
          try {
            const actorPerms = await resolveActorPermissionNames(req.userId)
            userPrivileged = isPrivileged({ permissions: Array.from(actorPerms) })
          } catch {}
        }

        if (!userPrivileged) {
          const userIdNum = Number(req.userId)
          if (!isNaN(userIdNum)) {
            try {
              const scopes = await db.user_org_scope.findMany({
                where: { user_id: userIdNum },
              })
              if (scopes && scopes.length > 0) {
                const scope = UserScopeService.buildEffectiveScope(scopes as any)
                const isLandSchedule =
                  req.checkableType === 'acq_land_schedule' ||
                  req.checkableType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
                  req.checkableType === 'acq_proposal'

                if (isLandSchedule) {
                  const proposal = await db.acq_proposal.findUnique({
                    where: { proposal_id: req.checkableId },
                    select: { area_cd: true, mine_cd: true },
                  })
                  if (proposal) {
                    let isAllowed = false
                    if (scope.level === 'HQ') {
                      isAllowed = true
                    } else if (scope.level === 'AREA') {
                      isAllowed = proposal.area_cd ? (scope.areaIds || []).includes(proposal.area_cd) : false
                    } else if (scope.level === 'UNIT') {
                      if (proposal.area_cd && proposal.mine_cd) {
                        const unitMines = scope.unitsByArea[proposal.area_cd] ?? []
                        isAllowed = unitMines.includes(proposal.mine_cd)
                      }
                    }
                    if (!isAllowed) {
                      return Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")
                    }
                  }
                }
              }
            } catch (scopeErr: any) {
              if (scopeErr.message?.includes('Forbidden')) {
                return Result.fail(scopeErr.message)
              }
            }
          }
        }
      }

      // Determine if we need to sync to parent (Bidirectional Inheritance)
      const rules = await this.repo.findRulesByModule(req.moduleCode);
      const rule = rules.find(r => r.id === chkId || (r as any).chk_id === chkId || r.chk_code === chkId);
      
      if (!rule) {
        return Result.fail('Checklist rule not found');
      }

      const targetChkId = (rule as any).chk_id || rule.id;
      if (!UUID_RE.test(targetChkId)) {
        return Result.fail(`Invalid UUID for chk_id: ${targetChkId}`);
      }

      const rawContextId = req.contextId || (req.respondentContext?.context_id as string | undefined) || ((req.respondentContext as any)?.contextId as string | undefined);
      const respondent_context = (rawContextId || req.respondentContext)
        ? {
            ...(req.respondentContext || {}),
            ...(rawContextId ? { context_id: rawContextId, contextId: rawContextId } : {}),
          }
        : undefined;

      // Deterministic Submission Hash (K20)
      const submissionHash = ChecklistIntegrityService.computeSubmissionHash({
        chkId: targetChkId,
        checkableType: req.checkableType,
        checkableId: req.checkableId,
        documentId: req.documentId,
        userInput: req.userInput,
        respondentContext: respondent_context,
        entryBy: req.userId,
      })

      const enrichedUserInput = {
        ...(typeof req.userInput === 'object' && req.userInput !== null ? req.userInput : {}),
        submission_hash: submissionHash,
        submissionHash,
      }

      const txManager = await this.getTxManager();
      return await txManager.runInTransaction(async (tx) => {
        const txArg = tx !== undefined ? [tx] : [];
        const eventTxArg = tx !== undefined ? [tx as any] : [];

        // 1. Always persist the child submission first
        const submission = await this.repo.upsertSubmission({
          chk_id: targetChkId,
          requirement_id: targetChkId,
          checkable_type: req.checkableType,
          checkable_id: req.checkableId,
          status: 'SUBMITTED',
          document_id: req.documentId,
          user_input: enrichedUserInput,
          respondent_context,
          entry_by: req.userId,
        }, ...txArg);

        // Immutable Audit Activity Logging (K19)
        try {
          await Audit.logCustomAction({
            activity: 'CHECKLIST_SUBMITTED',
            userId: req.userId,
            metadata: {
              chkId: targetChkId,
              checkableType: req.checkableType,
              checkableId: req.checkableId,
              documentId: req.documentId,
              status: 'SUBMITTED',
              submissionHash,
              isInherited: false,
            },
            chkId: targetChkId,
            checkableType: req.checkableType,
            checkableId: req.checkableId,
            documentId: req.documentId,
            status: 'SUBMITTED',
            submissionHash,
            isInherited: false,
          })
        } catch (auditErr: any) {
          console.warn('[UpdateChecklistSubmissionUseCase] Audit logging error:', auditErr?.message)
        }

        // Complete corresponding pending workflow_task if one exists
        try {
          const client = (tx as any) ?? db;
          if (client?.workflow_task) {
            let candidateTasks: any[] = [];
            if (client?.process_instance) {
              const instances = await client.process_instance.findMany({
                where: {
                  entity_type: req.checkableType,
                  entity_id: req.checkableId,
                },
                select: { id: true },
              });
              const instanceIds = instances.map((i: any) => i.id);
              if (instanceIds.length > 0) {
                candidateTasks = await client.workflow_task.findMany({
                  where: {
                    process_instance_id: { in: instanceIds },
                    task_type: 'CHECKLIST',
                    status: 'PENDING',
                  },
                });
              }
            }
            if (candidateTasks.length === 0) {
              candidateTasks = await client.workflow_task.findMany({
                where: {
                  task_type: 'CHECKLIST',
                  status: 'PENDING',
                },
              });
            }

            const matchingTasks = candidateTasks.filter((t: any) => {
              const meta = t.metadata_json as any;
              return meta?.chk_id === targetChkId || meta?.chk_code === rule.chk_code;
            });

            const completedBy = Number(req.userId);
            for (const task of matchingTasks) {
              await client.workflow_task.update({
                where: { workflow_task_id: task.workflow_task_id },
                data: {
                  status: 'COMPLETED',
                  completed_at: new Date(),
                  completed_by: isNaN(completedBy) ? null : completedBy,
                  updt_ts: new Date(),
                  updt_by: String(req.userId),
                },
              });
            }
          }
        } catch (taskErr) {
          console.warn('[UpdateChecklistSubmissionUseCase] Workflow task completion warning:', taskErr);
        }

        // a. Publish CHECKLIST_ITEM_SUBMITTED for child entity
        await EventBus.publish({
          event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
          module: req.moduleCode,
          entity_id: req.checkableId,
          user_id: req.userId,
          data: {
            chk_id: targetChkId,
            checkable_type: req.checkableType,
            checkable_id: req.checkableId,
            status: 'SUBMITTED',
            document_id: req.documentId,
            context_id: rawContextId,
            respondent_context,
          },
        }, ...eventTxArg);

        // 2. Dual persistence to parent if sync_to_parent is configured
        if (rule.sync_to_parent) {
          const syncConfig = rule.sync_to_parent as any;
          if (syncConfig.parent_type) {
            const resolver = this.registry.getResolver(req.moduleCode);
            const context = await resolver.resolve(req.checkableId);
            if (context?.parentId) {
              await this.repo.upsertSubmission({
                chk_id: targetChkId,
                requirement_id: targetChkId,
                checkable_type: syncConfig.parent_type,
                checkable_id: context.parentId,
                status: 'SUBMITTED',
                document_id: req.documentId,
                user_input: enrichedUserInput,
                respondent_context,
                entry_by: req.userId,
              }, ...txArg);

              // Immutable Audit Activity Logging for Inherited Submission (K19)
              try {
                await Audit.logCustomAction({
                  activity: 'CHECKLIST_SUBMITTED',
                  userId: req.userId,
                  metadata: {
                    chkId: targetChkId,
                    checkableType: req.checkableType,
                    checkableId: req.checkableId,
                    documentId: req.documentId,
                    status: 'SUBMITTED',
                    submissionHash,
                    isInherited: true,
                    parentType: syncConfig.parent_type,
                    parentId: context.parentId,
                  },
                  chkId: targetChkId,
                  checkableType: req.checkableType,
                  checkableId: req.checkableId,
                  documentId: req.documentId,
                  status: 'SUBMITTED',
                  submissionHash,
                  isInherited: true,
                  parentType: syncConfig.parent_type,
                  parentId: context.parentId,
                })
              } catch (auditErr: any) {
                console.warn('[UpdateChecklistSubmissionUseCase] Parent audit logging error:', auditErr?.message)
              }

              await EventBus.publish({
                event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
                module: syncConfig.parent_module || 'project',
                entity_id: context.parentId,
                user_id: req.userId,
                data: {
                  chk_id: targetChkId,
                  checkable_type: syncConfig.parent_type,
                  checkable_id: context.parentId,
                  status: 'SUBMITTED',
                  document_id: req.documentId,
                  context_id: rawContextId,
                  respondent_context,
                  is_inherited: true,
                  source_checkable_type: req.checkableType,
                  source_checkable_id: req.checkableId,
                },
              }, ...eventTxArg);
            }
          }
        }

        // b. Evaluate internal stage satisfaction
        try {
          const statusUseCase = await this.getStatusService();
          if (statusUseCase) {
            const statusRes = await statusUseCase.execute({
              moduleCode: req.moduleCode,
              checkableType: req.checkableType,
              checkableId: req.checkableId,
            });

            if (statusRes.isSuccess) {
              const status = statusRes.value;
              const stageCode = status?.currentStage?.code;

              if (stageCode) {
                const targetStage = status.stages?.find((s: any) => s.code === stageCode);
                const stageItems = targetStage?.items ?? (status.items?.filter((item: any) => item.stageCode === stageCode) ?? []);
                const mandatoryItems = stageItems.filter((item: any) => item.isMandatory);
                const isStageSatisfied = mandatoryItems.length === 0 || mandatoryItems.every((item: any) => item.isSatisfied);

                if (isStageSatisfied) {
                  await EventBus.publish({
                    event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
                    module: req.moduleCode,
                    entity_id: req.checkableId,
                    user_id: req.userId,
                    data: {
                      stage_code: stageCode,
                      checkable_type: req.checkableType,
                      checkable_id: req.checkableId,
                    },
                  }, ...eventTxArg);
                }
              }
            }
          }
        } catch (stageEvalErr) {
          console.warn('[UpdateChecklistSubmissionUseCase] Stage satisfaction evaluation warning:', stageEvalErr);
        }

        // c. Also publish CHECKLIST_UPDATED for real-time workspace synchronization
        await EventBus.publish({
          event_name: KNOWN_EVENTS.CHECKLIST_UPDATED,
          module: req.moduleCode,
          entity_id: req.checkableId,
          user_id: req.userId,
          data: {
            checkable_type: req.checkableType,
            checkable_id: req.checkableId,
            module_code: req.moduleCode,
            timestamp: Date.now(),
          },
        }, ...eventTxArg);

        return Result.ok(submission);
      });
    } catch (error: any) {
      return Result.fail(error.message);
    }
  }
}
