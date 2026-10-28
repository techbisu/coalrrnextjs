import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import type { GetChecklistStatusUseCase } from './GetChecklistStatusUseCase'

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
}

export class UpdateChecklistSubmissionUseCase implements IUseCase<UpdateChecklistSubmissionRequest, any> {
  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry,
    private getStatusUseCase?: GetChecklistStatusUseCase
  ) {}

  private async getStatusService(): Promise<GetChecklistStatusUseCase | undefined> {
    if (this.getStatusUseCase) return this.getStatusUseCase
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

      let targetType = req.checkableType;
      let targetId = req.checkableId;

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

      if (rule.sync_to_parent) {
        const syncConfig = rule.sync_to_parent as any;
        if (syncConfig.parent_type) {
          const resolver = this.registry.getResolver(req.moduleCode);
          const context = await resolver.resolve(req.checkableId);
          if (context.parentId) {
            targetType = syncConfig.parent_type;
            targetId = context.parentId;
          }
        }
      }

      const submission = await this.repo.upsertSubmission({
        chk_id: targetChkId,
        requirement_id: targetChkId,
        checkable_type: targetType,
        checkable_id: targetId,
        status: 'SUBMITTED',
        document_id: req.documentId,
        user_input: req.userInput,
        respondent_context,
        entry_by: req.userId
      });

      // a. Publish CHECKLIST_ITEM_SUBMITTED via EventBus.publish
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
      });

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
              const mandatoryItems = stageItems.filter((item: any) =>
                item.isMandatory && item.type !== 'generated_document' && item.type !== 'GENERATED_DOCUMENT'
              );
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
                });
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
      });

      return Result.ok(submission);
    } catch (error: any) {
      return Result.fail(error.message);
    }
  }
}
