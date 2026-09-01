import { NextRequest, NextResponse } from 'next/server';
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { ok, badRequest, serverError } from '@/app/api/_lib';
import { normalizeModuleCode, MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { z } from 'zod';
import { EventBus } from '@/core/notifications/EventBus';

const WorkflowTransitionSchema = z.object({
  moduleCode: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  transition: z.string().min(1), // Target Phase code
  role: z.string().optional(),
  comments: z.string().optional(),
  area_cd: z.string().optional(),
  mine_cd: z.string().optional(),
  unit_cd: z.string().optional(),
  target_user_id: z.string().optional(),
  target_role: z.string().optional(),
  target_mines: z.array(z.string()).optional(),
  recommendations: z.array(z.any()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = WorkflowTransitionSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(`Invalid transition parameters: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }

    const {
      moduleCode,
      entityType,
      entityId,
      transition: targetPhase, // For the new engine, this is the target phase
      role: providedRole,
      comments,
      target_user_id,
      target_role,
    } = parsed.data;

    const normalizedModule = normalizeModuleCode(moduleCode);
    const auth = await authorizeModuleApi(normalizedModule, 'transition');
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: 403 });
    }

    const userId = auth.user.id;
    const userRole = providedRole || auth.user.roles?.[0] || 'unit_office';

    if (normalizedModule === MODULE_CODES.LAND_SCHEDULE) {
       const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
       const landAcqSvc = new LandAcqWorkflowService();

       let assignedUserIds: number[] = [];
       if (target_user_id) {
          assignedUserIds = [parseInt(target_user_id, 10)];
       }

       if (targetPhase === 'intra_phase_forward' || targetPhase === 'forward_for_signature') {
          // INTRA-PHASE ROUTING: Keep same phase, assign next person dynamically.
          if (!target_role && assignedUserIds.length === 0) {
            return badRequest('Target role or user is required for intra-phase forwarding.');
          }

          const { db } = await import('@/lib/db');
          const instance = await db.process_instance.findFirst({
            where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' }
          });
          if (!instance) return badRequest('Active instance not found');

          // Spawn ad-hoc signature tasks — but skip if a matching task already exists
          const targetUserList = assignedUserIds.length > 0 ? assignedUserIds : [null];
          
          // Check for existing PENDING tasks with same assigned_role in current phase
          const existingTasks = await db.workflow_task.findMany({
            where: { process_instance_id: instance.id, status: 'PENDING', phase_code: instance.current_phase },
            select: { assigned_role: true, task_type: true }
          });
          
          for (const tUserId of targetUserList) {
            // Skip if a task for this role already exists
            if (target_role && existingTasks.some(t => t.assigned_role === target_role && t.task_type === 'SIGNATURE')) {
              continue;
            }
            const spawnResult = await landAcqSvc.spawnAdHocTask(entityId, {
              phaseCode: instance.current_phase,
              taskType: 'SIGNATURE',
              taskLabel: 'Review & Sign Form - VII',
              assignedUserId: tUserId ? tUserId : 0,
              assignedRole: target_role,
              isBlocking: false,
              metadataJson: { template_code: 'FORM_VII' },
              actorUserId: Number(userId),
              actorRole: userRole,
            });

            if (!spawnResult.isSuccess) {
              return badRequest(spawnResult.error as string);
            }
          }

          await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: 'LAND_SCHEDULE', entity_id: entityId, user_id: String(userId), data: { transition: 'intra_phase_forward', phase: instance.current_phase, comments } });
          return ok({ success: true, message: 'Proposal forwarded successfully (Intra-Phase)', toState: instance.current_phase });
       }

       // MACRO-PHASE ROUTING
       let realTargetPhase = targetPhase;
       if (targetPhase === 'forward') {
          // Find current phase and next phase
          const { db } = await import('@/lib/db');
          const instance = await db.process_instance.findFirst({
            where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' }
          });
          if (instance) {
            const currentPhase = instance.current_phase;
             const phases = [
              // DP / RFCTLARR flow
              'INITIATION',
              'UNIT_VERIFICATION',
              'CROSS_COLLIERY',
              'AREA_REVIEW',
              'HQ_REVIEW',
              'CMD_APPROVAL',

              // CBA flow
              'CBA_PREPARATION', 
              'CBA_UNIT_VERIFICATION', 
              'CBA_CROSS_COLLIERY', 
              'CBA_AREA_VERIFICATION',
              'CBA_HQ_VERIFICATION',
              'CBA_BOARD_ESCALATION',
              'CBA_FINAL_APPROVAL',
              'AdministrativeApproved', // Gateway state to Section 4

              // Section 4 Loop
              'Section4Unit',
              'Section4Area',
              'Section4Hq',

              // Section 7 Loop
              'Section7Unit',
              'Section7Area',
              'Section7Hq',

              // Section 9 Loop
              'Section9Unit',
              'Section9Area',
              'Section9Hq',

              // Section 11 Loop
              'Section11Unit',
              'Section11Area',
              'Section11Hq',

              'PendingFinalApproval',
              'FinalApproved'
            ];
            const idx = phases.indexOf(currentPhase);
            if (idx >= 0 && idx < phases.length - 1) {
              realTargetPhase = phases[idx + 1];
            }
          }
       }

       const result = await landAcqSvc.forwardToPhase(
         entityId,
         realTargetPhase,
         assignedUserIds,
         Number(userId),
         userRole,
         comments
       );

       if (!result.isSuccess) {
         return badRequest(result.error as string);
       }

       await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: 'LAND_SCHEDULE', entity_id: entityId, user_id: String(userId), data: { transition: 'forward', toPhase: realTargetPhase, comments } });
       return ok({ success: true, message: 'Workflow advanced successfully', toState: realTargetPhase });
    }

    // Default fallback
    return badRequest(`No workflow service registered for module ${normalizedModule}`);
  } catch (e: any) {
    console.error('Workflow transition error:', e);
    return serverError('Failed to transition workflow', e.message);
  }
}
