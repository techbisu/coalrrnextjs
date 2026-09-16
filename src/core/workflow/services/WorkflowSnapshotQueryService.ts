import 'server-only';
import { db } from '@/lib/db';
import type {
  WorkflowSnapshot,
  WorkflowAssignmentNode,
  WorkflowPendingAction,
  WorkflowPendingActionType,
  WorkflowTransitionOption,
  WorkflowActionItem,
} from '../types/snapshot.types';

export class WorkflowSnapshotQueryService {
  async getSnapshot(
    moduleCode: string,
    entityType: string,
    entityId: string,
    context: {
      userId?: number;
      userName?: string;
      userEmail?: string;
      role?: string;
      user?: any;
    }
  ): Promise<WorkflowSnapshot> {
    let instance = await db.process_instance.findFirst({
      where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
    });

    if (!instance) {
      console.warn(`[WorkflowSnapshot] No active process instance found for ${entityType}/${entityId}. Auto-spawning for testing...`);
      if (moduleCode === 'LAND_SCHEDULE') {
        const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
        const landAcqSvc = new LandAcqWorkflowService();
        
        // In this fallback, we assume acqModeId is CBA (1) if it's not provided, 
        // since this is just a dev-time fallback for un-seeded proposals.
        const spawnResult = await landAcqSvc.initProposalWorkflow(
           entityId,
           1, 
           context.userId || 1
        );

        if (!spawnResult.isSuccess) {
           throw new Error(`Failed to auto-spawn instance: ${spawnResult.error}`);
        }
      } else {
        throw new Error(`Auto-spawn not implemented for module ${moduleCode}. No active process instance found for ${entityType}/${entityId}`);
      }

      instance = await db.process_instance.findFirst({
         where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
      });

      if (!instance) {
         throw new Error(`Still no active process instance found after auto-spawn for ${entityType}/${entityId}`);
      }
    }

    // 1. Fetch Timeline Events
    const events = await db.timeline_event.findMany({
      where: { process_instance_id: instance.id },
      orderBy: { created_at: 'asc' },
    });

    // 2. Fetch Tasks
    let tasks = await db.workflow_task.findMany({
      where: { process_instance_id: instance.id },
      orderBy: { entry_ts: 'asc' },
    });

    // Self-healing: If we have an instance but 0 tasks for the current phase,
    // it probably means the instance was created before the seed script was run,
    // or the phase was reset/corrupted. Re-run init to spawn current-phase tasks.
    const hasCurrentPhaseTasks = tasks.some(t => t.phase_code === instance.current_phase);
    if (!hasCurrentPhaseTasks && moduleCode === 'LAND_SCHEDULE') {
      console.warn(`[WorkflowSnapshot] Instance ${instance.id} has 0 tasks. Auto-healing...`);
      const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
      const landAcqSvc = new LandAcqWorkflowService();
      
      const proposal = await db.acq_proposal.findUnique({ where: { proposal_id: entityId }});
      const acqModeId = proposal?.acq_mode_id ? Number(proposal.acq_mode_id) : 1;
      
      await landAcqSvc.initProposalWorkflow(entityId, acqModeId, context.userId || 1);
      
      // refetch tasks
      tasks = await db.workflow_task.findMany({
        where: { process_instance_id: instance.id },
        orderBy: { entry_ts: 'asc' },
      });
    }

    const assignments: WorkflowAssignmentNode[] = [];
    
    const phaseNames: Record<string, string> = {
      // DP / RFCTLARR phases
      INITIATION: 'Proposal Initiation & Drafting',
      AREA_REVIEW: 'Area Level Review',
      HQ_REVIEW: 'Headquarters Parallel Review',
      CMD_APPROVAL: 'CMD / Board Approval',
      // CBA phases
      CBA_PREPARATION: 'Preparation',
      CBA_UNIT_VERIFICATION: 'Unit Verification',
      CBA_CROSS_COLLIERY: 'Cross Colliery Verification',
      CBA_AREA_VERIFICATION: 'Area Verification',
      CBA_BOARD_ESCALATION: 'Board Deviation/Escalation',
      CBA_HQ_VERIFICATION: 'HQ Verification',
      CBA_FINAL_APPROVAL: 'Final Approval',
      AdministrativeApproved: 'Administrative Approved',
      Section4Unit: 'Section 4 - Unit Preparation',
      Section4Area: 'Section 4 - Area Vetting',
      Section4Hq: 'Section 4 - HQ Review',
      Section7Unit: 'Section 7 - Unit Preparation',
      Section7Area: 'Section 7 - Area Vetting',
      Section7Hq: 'Section 7 - HQ Review',
      Section9Unit: 'Section 9 - Unit Preparation',
      Section9Area: 'Section 9 - Area Vetting',
      Section9Hq: 'Section 9 - HQ Review',
      Section11Unit: 'Section 11 - Unit Preparation',
      Section11Area: 'Section 11 - Area Vetting',
      Section11Hq: 'Section 11 - HQ Review',
      PendingFinalApproval: 'Pending Final Approval',
      FinalApproved: 'Final Approved'
    };

    const currentPhase = instance.current_phase;
    const currentPhaseName = phaseNames[currentPhase] || currentPhase;

    // Map tasks to PendingActions — only include CURRENT phase tasks
    const allCurrentPhasePending: WorkflowPendingAction[] = tasks
      .filter(t => t.status === 'PENDING' && t.phase_code === currentPhase)
      // Filter out orphan ad-hoc tasks without sig_permission (created by intra_phase_forward)
      .filter(t => {
        if (t.task_type !== 'SIGNATURE' && t.task_type !== 'DOCUMENT_SIGNATURE') return true;
        const meta = t.metadata_json as any || {};
        return !!meta.sig_permission || !!meta.template_code || !!meta.document_type || !!meta.checklist_code || !!meta.milestone_code || !!meta.action_code;
      })
      .map(t => {
         const meta = t.metadata_json as any || {};
         // Use the actual descriptive task_label from the database!
         let label = t.task_label || t.task_type;
         let code = t.task_type;
         if (t.task_type === 'CHECKLIST') {
           code = meta.checklist_code ? `CHECKLIST_${meta.checklist_code}` : t.task_type;
         }
         if (t.task_type === 'MILESTONE') {
           code = meta.milestone_code || t.task_type;
         }
         if (t.task_type === 'DOCUMENT_SIGNATURE' || t.task_type === 'SIGNATURE') {
           code = meta.document_type || meta.template_code || t.task_type;
         }
         
         const isMe = t.assigned_user_id === context.userId;
         // If no user ID is assigned (role-based), check if user's role matches the task's required_role
         let roleMatch = false;
         if (!t.assigned_user_id && t.assigned_role && context.role) {
           const norm = (s: string) => s.toLowerCase().replace(/[-_\s]/g, '');
           const userRole = norm(context.role);
           const taskRole = norm(t.assigned_role);
           // Direct normalized match
           if (userRole === taskRole) {
             roleMatch = true;
           } else {
             // Map DB role names to canonical required_role keys for matching
             // Alias map: normalized DB role name -> list of normalized required_role values it matches
             const roleAliases: Record<string, string[]> = {
               'collierymanager': ['collierymanager', 'projectmanager'],
               'projectmanager': ['collierymanager', 'projectmanager'],
               'projectagent': ['projectagent', 'collieryagent'],
               'collieryagent': ['projectagent', 'collieryagent'],
               'arealandofficer': ['arealandofficer', 'areaofficer'],
               'areaofficer': ['arealandofficer', 'areaofficer'],
               'areageneralmanager': ['areagm', 'areageneralmanager'],
               'areagm': ['areagm', 'areageneralmanager'],
               'landclerk': ['landclerk'],
               'surveyor': ['surveyor', 'unitofficer'],
               'unitofficer': ['surveyor', 'unitofficer'],
               'arealandcellmember': ['arealandcellmember'],
               'unitoffice': ['collierymanager', 'projectmanager', 'projectagent', 'collieryagent', 'surveyor', 'landclerk', 'unitofficer'],
               'areaoffice': ['arealandofficer', 'areaofficer', 'areagm', 'areageneralmanager', 'arealandcellmember'],
             };
             const userAliases = roleAliases[userRole] || [userRole];
             roleMatch = userAliases.includes(taskRole);
           }
         }

         return {
           id: t.id,
           type: (t.task_type === 'SIGNATURE' ? 'DOCUMENT_SIGNATURE' : t.task_type) as WorkflowPendingActionType,
           code,
           label,
           status: 'PENDING',
           classification: (isMe || roleMatch) ? 'ACTIONABLE_BY_ME' : 'WAITING_ON_ASSIGNEE',
           requiredRole: t.assigned_role || undefined,
           isAuthorizedForCurrentUser: isMe || roleMatch,
           metadata: meta
         };
      });

    // Display: show ALL current-phase pending actions. UI consumers
    // (AcquisitionDetailTabs, WorkflowActionCommandCenter, UnifiedWorkflowTimeline)
    // split them into ACTIONABLE_BY_ME vs WAITING_ON_ASSIGNEE buckets themselves.
    const pendingActions = allCurrentPhasePending;

    // Batch-resolve actor users for action history display
    const allUserIds = [...new Set([...events.map(ev => ev.actor_user_id), ...events.map(ev => ev.target_user_id)].filter(Boolean))];
    let resolvedUsers: Record<number, { id: number; name: string; designation?: string }> = {};
    if (allUserIds.length > 0) {
      try {
        const users = await db.user.findMany({
          where: { id: { in: allUserIds.map(Number) } },
          select: { id: true, name: true, designation: true },
        });
        for (const u of users) {
          resolvedUsers[Number(u.id)] = { id: Number(u.id), name: u.name, designation: u.designation ?? undefined };
        }
      } catch { /* non-critical — leave resolvedUsers empty */ }
    }

    const actions: WorkflowActionItem[] = events.map(ev => {
      const meta = (ev.metadata_json as any) || {};
      let displayLabel = meta.task_label || ev.event_type;
      
      if (displayLabel === 'TASK_COMPLETED') {
        displayLabel = 'Task Completed';
      } else if (displayLabel === 'PHASE_TRANSITION') {
        displayLabel = 'Forwarded to Next Stage';
      } else if (displayLabel === 'TASK_ASSIGNED') {
        displayLabel = 'Task Assigned';
      }

      const actorUserId = ev.actor_user_id ? Number(ev.actor_user_id) : null;
      const resolvedUser = actorUserId ? resolvedUsers[actorUserId] : undefined;
      const targetUserId = ev.target_user_id ? Number(ev.target_user_id) : null;
      const resolvedTarget = targetUserId ? resolvedUsers[targetUserId] : undefined;
      const targetLabel = resolvedTarget
        ? resolvedTarget.name + (resolvedTarget.designation ? ' (' + resolvedTarget.designation + ')' : '')
        : meta.target_role || undefined;

      return {
        id: String(ev.id),
        label: displayLabel,
        actionCode: ev.event_type,
        status: 'COMPLETED',
        completedAt: ev.created_at.toISOString(),
        completedBy: String(ev.actor_user_id),
        completedUser: resolvedUser || undefined,
        completedRole: ev.actor_role || undefined,
        targetRecipientLabel: targetLabel,
        justification: ev.message || undefined
      };
    });

    // Group events by phase to build historical assignment nodes
    const eventsByPhase = new Map<string, typeof events>();
    for (const ev of events) {
      const meta = (ev.metadata_json as any) || {};
      const phase = meta.phase_code || meta.target_phase || currentPhase;
      if (!eventsByPhase.has(phase)) eventsByPhase.set(phase, []);
      eventsByPhase.get(phase)!.push(ev);
    }

    // Build assignment nodes for ALL phases (completed + current)
    const allPhasesInOrder = [...new Set(tasks.map(t => t.phase_code).filter(Boolean))];
    if (!allPhasesInOrder.includes(currentPhase)) allPhasesInOrder.push(currentPhase);

    for (const phase of allPhasesInOrder) {
      const phaseTasks = tasks.filter(t => t.phase_code === phase);
      const phaseEvents = eventsByPhase.get(phase) || [];
      const isCurrentPhase = phase === currentPhase;
      const allPhaseTasksDone = phaseTasks.length > 0 && phaseTasks.every(t => t.status === 'COMPLETED');
      const hasPending = phaseTasks.some(t => t.status === 'PENDING');
      
      const phaseStatus: 'COMPLETED' | 'CURRENT' | 'WAITING' = isCurrentPhase 
        ? 'CURRENT' 
        : allPhaseTasksDone ? 'COMPLETED' : hasPending ? 'WAITING' : 'COMPLETED';

      // Map phase events to action items with CLEAN labels
      const phaseActions: WorkflowActionItem[] = phaseEvents.map(ev => {
        const meta = (ev.metadata_json as any) || {};
        let displayLabel = meta.task_label || ev.event_type;

        // Clean up raw event type labels
        if (displayLabel === 'TASK_COMPLETED') {
          displayLabel = meta.description || meta.actual_task_label || 'Task Completed';
        } else if (displayLabel === 'PHASE_TRANSITION') {
          const targetPhase = meta.target_phase || meta.to_phase || '';
          const targetName = phaseNames[targetPhase] || targetPhase;
          displayLabel = meta.description || (targetName ? 'Forwarded to ' + targetName : 'Forwarded to Next Stage');
        } else if (displayLabel === 'TASK_ASSIGNED') {
          displayLabel = meta.description || meta.task_label || ev.message || 'Task Assigned';
        } else if (displayLabel === 'SIGNATURE_COMPLETED' || displayLabel === 'DOCUMENT_SIGNED') {
          const docType = meta.document_type || meta.template_code || '';
          displayLabel = meta.description || (docType ? docType + ' signed' : 'Document signed');
        }

        const actorUserId = ev.actor_user_id ? Number(ev.actor_user_id) : null;
        const resolvedUser = actorUserId ? resolvedUsers[actorUserId] : undefined;
        const targetUserId = ev.target_user_id ? Number(ev.target_user_id) : null;
        const resolvedTarget = targetUserId ? resolvedUsers[targetUserId] : undefined;
        const targetLabel = resolvedTarget
          ? resolvedTarget.name + (resolvedTarget.designation ? ' (' + resolvedTarget.designation + ')' : '')
          : meta.target_role || undefined;

        return {
          id: String(ev.id),
          label: displayLabel,
          actionCode: ev.event_type,
          status: 'COMPLETED' as const,
          completedAt: ev.created_at.toISOString(),
          completedBy: String(ev.actor_user_id),
          completedUser: resolvedUser || undefined,
          completedRole: ev.actor_role || undefined,
          targetRecipientLabel: targetLabel,
          justification: ev.message || undefined
        };
      });

      // For historical phases, show completed tasks as pendingActions with COMPLETED status
      const historicalPending: WorkflowPendingAction[] = phaseTasks
        .filter(t => t.status === 'COMPLETED')
        .map(t => {
          const meta = t.metadata_json as any || {};
          return {
            id: t.id,
            type: (t.task_type === 'SIGNATURE' ? 'DOCUMENT_SIGNATURE' : t.task_type) as WorkflowPendingActionType,
            code: t.task_type,
            label: t.task_label || t.task_type,
            status: 'COMPLETED' as const,
            classification: 'COMPLETED' as const,
            requiredRole: t.assigned_role || undefined,
            isAuthorizedForCurrentUser: false,
            metadata: meta
          };
        });

      // Only include actionable pendingActions for current phase
      const nodePendingActions = isCurrentPhase ? pendingActions : historicalPending;

      assignments.push({
        id: 'phase-' + phase,
        stageName: phaseNames[phase] || phase,
        assignedRole: context.role || 'unit_office',
        assignedUser: context.userId ? { id: context.userId, name: context.userName || 'Assigned User' } : undefined,
        status: phaseStatus,
        actions: phaseActions,
        pendingActions: nodePendingActions
      });
    }

    const availableTransitions: WorkflowTransitionOption[] = [];
    const allPendingDone = allCurrentPhasePending.length === 0;
    const actionableByMeCount = pendingActions.filter(a => a.classification === 'ACTIONABLE_BY_ME').length;
    // Count ALL blocking tasks in current phase (regardless of assignee) for the transition gate
    const currentPhaseBlockingCount = allCurrentPhasePending.filter(a => {
      const task = tasks.find(t => t.id === a.id);
      return task?.is_blocking && a.status !== 'COMPLETED';
    }).length;
    const isTerminal = currentPhase === 'FinalApproved' || currentPhase === 'COMPLETED';

    // INTRA-PHASE FORWARDING: Allowed when user's own tasks are completed (even if others are pending)
    const intraPhasePhases = [
      'CBA_UNIT_VERIFICATION', 'CBA_CROSS_COLLIERY', 'CBA_AREA_VERIFICATION', 'CBA_BOARD_ESCALATION', 'CBA_HQ_VERIFICATION',
      'Section4Unit', 'Section4Area', 'Section4Hq',
      'Section7Unit', 'Section7Area', 'Section7Hq',
      'Section9Unit', 'Section9Area', 'Section9Hq',
      'Section11Unit', 'Section11Area', 'Section11Hq'
    ];
    if (actionableByMeCount === 0 && !isTerminal && intraPhasePhases.includes(currentPhase)) {
      availableTransitions.push({
         transitionId: 'intra_phase_forward',
         name: 'intra_phase_forward',
         label: 'Forward for Next Signature',
         fromState: currentPhase,
         toState: 'INTRA_PHASE',
         requiredRole: context.role || 'unit_office',
         isAllowed: true,
         recipient: {
           required: true,
           selectionType: 'USER',
         },
         destination: {
           state: 'INTRA_PHASE',
           label: 'Next Signatory',
           targetRole: context.role || 'unit_office',
         },
         reason: { required: true },
         supportingDocument: { allowed: true, required: false },
      });
    }

    // MACRO-PHASE FORWARDING: Only allowed when ALL blocking tasks in the current phase are done
    if (currentPhaseBlockingCount === 0 && !isTerminal) {
       // Include recipient config so the UI shows a user picker for assigning the next stage's tasks
       availableTransitions.push({
          transitionId: 'forward',
          name: 'forward',
          label: 'Forward to Next Stage',
          fromState: currentPhase,
          toState: 'NEXT',
          requiredRole: context.role || 'unit_office',
          isAllowed: true,
          recipient: {
            required: true,
            selectionType: 'USER',
          },
          destination: {
            state: 'NEXT',
            label: 'Next Stage Assignee',
            targetRole: context.role || 'unit_office',
          },
          reason: {
            required: true,
          },
          supportingDocument: {
            allowed: true,
            required: false,
          },
       });
     }


    // RETURN TO PREVIOUS STAGE
    const allGroups = await db.process_step_group.findMany({
      where: { process_code: 'LAND_SCHEDULE', is_active: true },
      select: { group_code: true, required_for_transition: true }
    });
    const isFirstPhase = !allGroups.some(g => g.required_for_transition === currentPhase);
    
    if (!isTerminal && !isFirstPhase) {
      const prevGroup = allGroups.find(g => g.required_for_transition === currentPhase);
      const previousPhase = prevGroup?.group_code || null;
      const previousPhaseName = previousPhase ? (phaseNames[previousPhase] || previousPhase) : 'Previous Stage';
      
      if (previousPhase) {
        availableTransitions.push({
          transitionId: 'return_to_previous',
          name: 'return_to_previous',
          label: 'Return to ' + previousPhaseName,
          fromState: currentPhase,
          toState: previousPhase,
          requiredRole: context.role || 'unit_office',
          isAllowed: true,
          recipient: { required: false, selectionType: 'USER' },
          destination: { state: previousPhase, label: 'Return to ' + previousPhaseName, targetRole: undefined },
          reason: { required: true },
          supportingDocument: { allowed: true, required: false },
        });
      }
    }

    const completedCount = tasks.filter(t => t.status === 'COMPLETED' && t.phase_code === currentPhase).length;
    const waitingOnOthersCount = allCurrentPhasePending.filter(a => a.classification === 'WAITING_ON_ASSIGNEE').length;

    // ── Compute nextSuggestedRecipient from WAITING_ON_ASSIGNEE tasks ─────
    const nextWaitingTasks = allCurrentPhasePending
      .filter(a => a.classification === 'WAITING_ON_ASSIGNEE' && a.status !== 'COMPLETED');
    
    let nextSuggestedRecipient: { role?: string; reason?: string; count: number } | null = null;
    if (nextWaitingTasks.length > 0) {
      const firstWaiting = nextWaitingTasks[0];
      nextSuggestedRecipient = {
        role: firstWaiting.requiredRole || undefined,
        reason: firstWaiting.label,
        count: nextWaitingTasks.length,
      };
    }

    // ── Compute fromUser for display ─────────────────────────────────────
    const currentUserTasks = tasks.filter(t => 
      t.assigned_user_id === context.userId && t.phase_code === currentPhase && t.status === 'PENDING'
    );
    const fromUser = context.userId ? {
      id: context.userId,
      name: context.userName || 'Current User',
      role: context.role,
      taskCount: currentUserTasks.length,
      completedCount: tasks.filter(t => 
        t.assigned_user_id === context.userId && t.phase_code === currentPhase && t.status === 'COMPLETED'
      ).length,
    } : null;

    return {
      context: { moduleCode, entityType, entityId },
      currentState: {
        stateCode: currentPhase,
        label: currentPhaseName,
        color: 'blue',
        stepOrder: 1,
        isTerminal: currentPhase === 'CBA_SECTION_11'
      },
      currentAssignment: {
        assignedRole: context.role || 'unit_office',
        assignedUser: context.userId ? { id: context.userId, name: context.userName || '' } : undefined,
        // The current user 'is assigned' when they hold a pending task in the active phase
        // (directly, or via their role's unassigned WAITING_ON_ASSIGNEE tasks).
        isCurrentUserAssigned:
          actionableByMeCount > 0 ||
          allCurrentPhasePending.some(a => a.classification === 'WAITING_ON_ASSIGNEE' && a.requiredRole && context.role &&
            a.requiredRole.toLowerCase().replace(/[-_\s]/g, '') === context.role.toLowerCase().replace(/[-_\s]/g, '')),
        pendingActions
      },
      assignments,
      availableTransitions,
      pendingWorkSummary: {
        actionableByMeCount,
        waitingOnOthersCount,
        completedCount,
        blockedCount: 0
      },
      currentUserCapabilities: {
        canPerformTransition: allPendingDone,
        canSignPendingDocument: false,
        canRecordMilestone: false,
        activeRole: context.role
      },
      nextSuggestedRecipient,
      fromUser,
      updatedAt: new Date().toISOString()
    };
  }
}

export const workflowSnapshotQueryService = new WorkflowSnapshotQueryService();
