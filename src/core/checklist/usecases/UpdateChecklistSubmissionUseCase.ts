import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IChecklistRepository } from '../interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '../registry/ChecklistContextRegistry'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'

export interface UpdateChecklistSubmissionRequest {
  moduleCode: string;
  chk_id?: string;
  requirementId?: string;
  checkableType: string;
  checkableId: string;
  documentId?: string;
  userInput?: any;
  userId: string;
}

export class UpdateChecklistSubmissionUseCase implements IUseCase<UpdateChecklistSubmissionRequest, any> {
  constructor(
    private repo: IChecklistRepository,
    private registry: ChecklistContextRegistry
  ) {}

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
      console.log(`[UpdateChecklist] chkId = ${chkId}`);
      console.log(`[UpdateChecklist] rules =`, rules.map(r => ({ chk_id: (r as any).chk_id, id: (r as any).id, chk_code: r.chk_code })));
      const rule = rules.find(r => r.id === chkId || (r as any).chk_id === chkId);
      
      if (!rule) {
        return Result.fail('Checklist rule not found');
      }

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
        chk_id: chkId,
        requirement_id: chkId,
        checkable_type: targetType,
        checkable_id: targetId,
        status: 'SUBMITTED',
        document_id: req.documentId,
        user_input: req.userInput,
        entry_by: req.userId
      });

      return Result.ok(submission);
    } catch (error: any) {
      return Result.fail(error.message);
    }
  }
}
