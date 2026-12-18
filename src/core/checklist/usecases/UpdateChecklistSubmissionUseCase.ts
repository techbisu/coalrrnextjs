import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import {
  WorkflowFreezeService,
  workflowFreezeService,
} from '@/core/workflow/services/WorkflowFreezeService'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import { Audit } from '@/core/audit/services/AuditService'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'
import { ChecklistIntegrityService } from '../services/ChecklistIntegrityService'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { resolveActorPermissionNames } from '@/core/authorization/utils/actor-permissions'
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
    scope?: any;
  };
}

export class UpdateChecklistSubmissionUseCase implements IUseCase<UpdateChecklistSubmissionRequest, any> {
  private readonly hasCustomFreezeService: boolean
  private freezeService: WorkflowFreezeService

  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry,
    private getStatusUseCase?: GetChecklistStatusUseCase,
    private transactionManager?: ITransactionManager,
    freezeService?: WorkflowFreezeService
  ) {
    this.hasCustomFreezeService = Boolean(freezeService)
    this.freezeService = freezeService ?? workflowFreezeService
  }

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

  private checkProposalInScope(
    scope: any,
    proposal: { area_cd: string | null; mine_cd: string | null; cross_colliery_cds?: any }
  ): boolean {
    if (!scope || scope.level === 'HQ') return true

    const proposalArea = proposal.area_cd ? proposal.area_cd.trim().toUpperCase() : ''
    const proposalMine = proposal.mine_cd ? proposal.mine_cd.trim().toUpperCase() : ''

    if (scope.level === 'AREA') {
      const userAreaIds = (scope.areaIds || []).map((a: string) => a.trim().toUpperCase())
      return proposalArea ? userAreaIds.includes(proposalArea) : false
    }

    if (scope.level === 'UNIT') {
      const matchedAreaKey = Object.keys(scope.unitsByArea || {}).find(
        k => k.trim().toUpperCase() === proposalArea
      )
      const unitMines = matchedAreaKey
        ? (scope.unitsByArea[matchedAreaKey] ?? []).map((m: string) => m.trim().toUpperCase())
        : []

      // If unit officer has area-wide assignment in this area (no specific mines)
      if (matchedAreaKey && unitMines.length === 0) {
        return true
      }
      if (proposalMine && unitMines.includes(proposalMine)) {
        return true
      }
      if (proposal.cross_colliery_cds) {
        const crossCollieries: string[] = Array.isArray(proposal.cross_colliery_cds)
          ? proposal.cross_colliery_cds.map((c: any) => String(c).trim().toUpperCase())
          : []
        const allUserMines = Object.values(scope.unitsByArea || {})
          .flat()
          .map((m: any) => String(m).trim().toUpperCase())
        if (crossCollieries.some(c => allUserMines.includes(c))) {
          return true
        }
      }
    }

    return false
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

      // Generic workflow freeze lock (BR-8 / Phase 20)
      try {
        const freezeGate = await this.freezeService.assertEntityUnfrozen(
          req.checkableType,
          req.checkableId
        );
        if (freezeGate.isFailure) {
          return Result.fail(String(freezeGate.error));
        }
      } catch (freezeErr: any) {
        const msg = String(freezeErr?.message || '');
        const isTestDbUnavailable =
          !this.hasCustomFreezeService &&
          this.freezeService === workflowFreezeService &&
          process.env.NODE_ENV === 'test' &&
          (freezeErr?.name === 'PrismaClientInitializationError' ||
            freezeErr?.code === 'EACCES' ||
            freezeErr?.code === 'ECONNREFUSED' ||
            freezeErr?.code === 'P1001' ||
            msg.includes('connect EACCES') ||
            msg.includes('connect ECONNREFUSED'));
        if (!isTestDbUnavailable) {
          throw freezeErr;
        }
      }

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
              let scope = req.user?.scope
              if (!scope) {
                const scopes = await db.user_org_scope.findMany({
                  where: { user_id: userIdNum, effective_to: null },
                })
                if (scopes && scopes.length > 0) {
                  scope = UserScopeService.buildEffectiveScope(scopes as any)
                }
              }

              if (scope) {
                let canonicalType = req.checkableType
                try {
                  canonicalType = normalizeCheckableEntityType(req.checkableType)
                } catch {
                  canonicalType = (req.checkableType || '').toLowerCase()
                }

                const isLandSchedule =
                  canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
                  canonicalType === 'acq_land_schedule' ||
                  canonicalType === 'acq_proposal' ||
                  canonicalType === 'land_schedule'

                if (isLandSchedule) {
                  let proposal = await db.acq_proposal.findUnique({
                    where: { proposal_id: req.checkableId },
                    select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
                  })

                  // If not found by proposal_id UUID, check if checkableId is plot_schedule ID
                  if (!proposal) {
                    try {
                      const plot = await db.plot_schedule.findFirst({
                        where: {
                          OR: [
                            { proposal_id: req.checkableId },
                            ...(isNaN(Number(req.checkableId)) ? [] : [{ schedule_id: BigInt(req.checkableId) }]),
                          ],
                        },
                        select: {
                          acq_proposal: {
                            select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
                          },
                        },
                      })
                      if (plot?.acq_proposal) {
                        proposal = plot.acq_proposal
                      }
                    } catch {}
                  }

                  if (proposal) {
                    if (!this.checkProposalInScope(scope, proposal)) {
                      return Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")
                    }
                  }
                } else if (
                  canonicalType === CHECKABLE_ENTITY_TYPES.PROJECT ||
                  canonicalType === 'project' ||
                  canonicalType === 'project_master'
                ) {
                  const proj = await db.project.findUnique({
                    where: { projCd: req.checkableId },
                    select: {
                      project_mines: {
                        select: {
                          mine_cd: true,
                          mine: { select: { area_cd: true, mine_cd: true } },
                        },
                      },
                    },
                  })
                  if (proj && proj.project_mines && proj.project_mines.length > 0) {
                    let isAllowed = false
                    if (scope.level === 'HQ') {
                      isAllowed = true
                    } else if (scope.level === 'AREA') {
                      const userAreaIds = (scope.areaIds || []).map((a: string) => a.trim().toUpperCase())
                      const projAreas = proj.project_mines.map(pm => pm.mine.area_cd ? pm.mine.area_cd.trim().toUpperCase() : '').filter(Boolean)
                      isAllowed = projAreas.some(pa => userAreaIds.includes(pa))
                    } else if (scope.level === 'UNIT') {
                      const userMines = Object.values(scope.unitsByArea || {})
                        .flat()
                        .map((m: any) => String(m).trim().toUpperCase())
                      const projMines = proj.project_mines.map(pm => pm.mine_cd ? pm.mine_cd.trim().toUpperCase() : '').filter(Boolean)
                      isAllowed = projMines.some(pm => userMines.includes(pm))
                    }
                    if (!isAllowed) {
                      return Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")
                    }
                  }
                } else if (canonicalType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
                  const payroll = await db.compensation_payroll.findUnique({
                    where: { id: req.checkableId },
                    select: {
                      acq_proposal: {
                        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
                      },
                    },
                  })
                  if (payroll?.acq_proposal) {
                    if (!this.checkProposalInScope(scope, payroll.acq_proposal)) {
                      return Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")
                    }
                  }
                } else if (canonicalType === CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM) {
                  const claim = await db.form_i_claim.findUnique({
                    where: { id: req.checkableId },
                    select: { proposal_id: true },
                  })
                  if (claim?.proposal_id) {
                    const proposal = await db.acq_proposal.findUnique({
                      where: { proposal_id: claim.proposal_id },
                      select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
                    })
                    if (proposal) {
                      if (!this.checkProposalInScope(scope, proposal)) {
                        return Result.fail("Forbidden: entity is outside user's organization scope (BR-23)")
                      }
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

      // G-7: Reject resubmission that would clobber an APPROVED submission
      const existingSubmission = this.repo.findSubmission
        ? await this.repo.findSubmission(targetChkId, req.checkableType, req.checkableId)
        : null
      if (existingSubmission && existingSubmission.status === 'APPROVED') {
        const hasApproveRevoke = req.user?.permissions?.some(
          (p: string) => p.includes('APPROVE') || p.includes('REVOKE') || p.includes('CHECKLIST_APPROVE')
        ) ?? false
        if (!hasApproveRevoke) {
          return Result.fail(
            `CHECKLIST_APPROVED_IMMUTABLE: Checklist item ${targetChkId} is already APPROVED. Resubmission requires approve/revoke permission.`
          )
        }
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
              // G-4: Fail closed — never complete another entity's checklist task.
              // Do NOT fall back to a global scan of all PENDING CHECKLIST tasks.
              // Only complete tasks that are scoped to this checkable entity.
              candidateTasks = []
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
