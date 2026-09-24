'use server'

import { Container } from '@/infrastructure/di/Container'
import { ChecklistQuerySchema, UpdateSubmissionSchema } from '@/core/validation/schemas/checklist.schema'
import { normalizeModuleCode } from '@/core/config/module-codes.config'

export async function getChecklistStatus(moduleCode: string, checkableType: string, checkableId: string) {
  console.log(`[SERVER ACTION] getChecklistStatus started for ${checkableId}`);
  try {
    const parseResult = ChecklistQuerySchema.safeParse({ moduleCode, checkableType, checkableId });
    if (!parseResult.success) {
      throw new Error(`Validation failed: ${parseResult.error.message}`);
    }

    const user = await getCurrentUser().catch(() => null);
    const userPermissions = user?.permissions || [];

    const result = await Container.getChecklistStatusUseCase!.execute({
      ...parseResult.data,
      userPermissions,
    } as any);

    if (result.isFailure) {
      console.log(`[SERVER ACTION] getChecklistStatus failed:`, result.error);
      throw new Error(result.error as string);
    }

    console.log(`[SERVER ACTION] getChecklistStatus success for ${checkableId}`);
    return result.value;
  } catch (err) {
    console.error(`[SERVER ACTION] Error in getChecklistStatus:`, err);
    throw err;
  }
}

import { getCurrentUser } from '@/lib/auth'

export async function updateChecklistSubmission(req: {
  moduleCode: string;
  chk_id?: string;
  requirementId?: string;
  checkableType: string;
  checkableId: string;
  documentId?: string;
  userInput?: any;
}) {
  // 1. Mandatory Auth Check
  const user = await getCurrentUser()
  if (!user) {
    throw new Error('Unauthorized')
  }

  // 2. Input Validation
  const parseResult = UpdateSubmissionSchema.safeParse(req);
  if (!parseResult.success) {
    throw new Error(`Validation failed: ${parseResult.error.message}`);
  }

  // Normalize module aliases so lookups match the DB seed codes
  // (e.g. PROJECT_MASTER -> PROJECT, same as /api/checklists/status).
  const moduleCode = normalizeModuleCode(req.moduleCode) as string;

  // 3. Execute UseCase
  const result = await Container.updateChecklistSubmissionUseCase!.execute({
    ...parseResult.data,
    moduleCode,
    userId: user.id
  });

  if (result.isFailure) {
    throw new Error(result.error as string);
  }

  // 4. Check if Checklist Stage is fully satisfied to complete Workflow Task
  try {
    const statusRes = await Container.getChecklistStatusUseCase!.execute({
      moduleCode,
      checkableType: req.checkableType,
      checkableId: req.checkableId,
      userPermissions: user.permissions || [],
    } as any);

    if (statusRes.isSuccess) {
      const status = statusRes.value;
      const stageCode = status.currentStage?.code;
      
      if (stageCode) {
        // Auto-complete if all mandatory operational items are satisfied
        const mandatoryOperationalItems = status.items.filter((item: any) => 
          item.isMandatory && item.type !== 'generated_document' && item.type !== 'GENERATED_DOCUMENT'
        );
        const satisfiedOperational = mandatoryOperationalItems.filter((item: any) => item.isSatisfied);
        
        const isChecklistSatisfied = mandatoryOperationalItems.length === 0 || 
                                     satisfiedOperational.length === mandatoryOperationalItems.length;

        if (isChecklistSatisfied) {
          // Complete the checklist task in the workflow engine
          const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
          const landAcqSvc = new LandAcqWorkflowService();
          await landAcqSvc.onChecklistSatisfied(
            req.checkableId,
            stageCode, // metadata check: checklist_code matches stage code or specific CL code
            Number(user.id)
          );
        }
      }
    }
  } catch (err) {
    console.error('[Checklist Action] Auto-completion hook failed:', err);
  }

  return result.value;
}
