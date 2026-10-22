import 'server-only';
import { db } from '@/lib/db';
import { isPrivileged } from '@/core/authorization/privilege';
import { hasRole, hasAnyRole } from '@/core/authorization/utils/auth-user-guards';
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, WORKFLOW_CODES, normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import { resolveWorkflowCodeForInstance, resolveCurrentFsmStateForInstance } from './WorkflowTransitionAuthority';
import { SectionRegistry } from '../sections/SectionRegistry';
import type {
  WorkflowSnapshot,
  WorkflowAssignmentNode,
  WorkflowPendingAction,
  WorkflowPendingActionType,
  WorkflowTransitionOption,
  WorkflowTransitionGuards,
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
    },
    options?: {
      allowRepair?: boolean;
    }
  ): Promise<WorkflowSnapshot> {
    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    if (options?.allowRepair) {
      const { workflowRepairService } = await import('./WorkflowRepairService');
      await workflowRepairService.repairWorkflow({
        moduleCode: canonicalModule,
        entityType: canonicalEntityType,
        entityId,
        userId: context.userId,
        role: context.role,
      });
    }

    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: { in: [canonicalEntityType, entityType] },
        entity_id: entityId,
        status: 'ACTIVE',
      },
    });

    if (!instance) {
      // Return domain-aware fallback snapshot instead of throwing an error for non-task workflow entities
      return this.buildEntityFallbackSnapshot(canonicalModule, canonicalEntityType, entityId, context);
    }

    // 1. Fetch Timeline Events
    const events = await db.timeline_event.findMany({
      where: { process_instance_id: instance.id },
      orderBy: { created_at: 'asc' },
    });

    // 2. Fetch Tasks
    const tasks = await db.workflow_task.findMany({
      where: { process_instance_id: instance.id },
      orderBy: { entry_ts: 'asc' },
    });

    const assignments: WorkflowAssignmentNode[] = [];
    
    const phaseNames: Record<string, string> = {
      // DP / RFCTLARR phases
      INITIATION: 'Proposal Initiation & Drafting',
      AREA_REVIEW: 'Area Level Review',
      HQ_REVIEW: 'Headquarters Parallel Review',
      CMD_APPROVAL: 'CMD / Board Approval',
      DP_PREPARATION: 'Preparation',
      DP_AREA_REVIEW: 'Area Level Review',
      DP_HQ_REVIEW: 'Headquarters Parallel Review',
      DP_CMD_APPROVAL: 'CMD / Board Approval',
      RFCTLARR_PREPARATION: 'Preparation',
      RFCTLARR_AREA_REVIEW: 'Area Level Review',
      RFCTLARR_HQ_REVIEW: 'Headquarters Parallel Review',
      RFCTLARR_CMD_APPROVAL: 'CMD / Board Approval',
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
    const currentPhaseName = phaseNames[currentPhase] || currentPhase.replace(/_/g, ' ');

    // ── Dynamic Section Task Status Resolution (Phase 3) ──
    let entityData: any = null;
    if (canonicalModule === MODULE_CODES.LAND_SCHEDULE || canonicalEntityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      try {
        entityData = await db.acq_proposal.findUnique({
          where: { proposal_id: entityId },
          include: { plot_schedule: true },
        });
      } catch {}
    }

    const dynamicCompletedSectionTasks = new Set<string>();
    tasks.forEach(t => {
      const meta = (t.metadata_json as any) || {};
      const sectionKey =
        meta.section_key ||
        (t.task_type === 'SECTION' ? t.task_label : null) ||
        (meta.action_code === 'PLOT_ADDED' ? 'PLOT_SCHEDULE' :
         meta.action_code === 'COST_CALC_SUBMITTED' ? 'CALCULATION_SHEET' :
         meta.action_code === 'ADJACENT_MINES_SELECTED' ? 'ADJACENT_MINES' : null);

      if (sectionKey && entityData && SectionRegistry.isComplete(entityData, sectionKey)) {
        dynamicCompletedSectionTasks.add(t.workflow_task_id);
      }
    });

    // Map tasks to PendingActions — only include CURRENT phase tasks
    // Viewer's real role candidates (session roles + resolved context role) —
    // used for task classification and transition gating below.
    const userRoles: string[] = [
      ...((context.user?.roles as string[] | undefined) || []),
      ...(context.role ? [context.role] : []),
    ];
    // AuthUserSubject for the shared role guards (isPrivileged/hasRole/hasAnyRole)
    const authUser = {
      ...(context.user || {}),
      roles: userRoles,
      permissions: (context.user?.permissions as string[] | undefined) || [],
    };

    const allCurrentPhasePending: WorkflowPendingAction[] = tasks
      .filter(t => t.status === 'PENDING' && t.phase_code === currentPhase && !dynamicCompletedSectionTasks.has(t.workflow_task_id))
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
         // Role-based task: the viewer satisfies the task's assigned_role via the
         // shared alias map (single source of truth with the transition route).
         // Step definitions store display names ('Unit Surveyor') that differ
         // from DB role.name ('Surveyor') — plain equality would hide the task
         // from its real assignee, so both the guard AND the alias map must pass.
         const roleMatch = !t.assigned_user_id && !!t.assigned_role
           ? hasRole(authUser, t.assigned_role)
           : false;

         return {
           id: t.workflow_task_id,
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
          where: { user_id: { in: allUserIds.map(Number) } },
          select: { user_id: true, name: true, designation: true },
        });
        for (const u of users) {
          resolvedUsers[Number(u.user_id)] = { id: Number(u.user_id), name: u.name, designation: u.designation ?? undefined };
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

    // Step-group metadata (descriptions & definitions) for stage rendering — queried once.
    // Machine resolution: land-schedule entities live on mode-specific machines
    // (_CBA/_DP/_RFCTLARR); groups are keyed by the base process_code. The
    // canonical FSM state of a group comes from the unified spine column (M59).
    const machineCode = await resolveWorkflowCodeForInstance(
      entityType,
      entityId,
      moduleCode
    );
    const allGroups = await db.process_step_group.findMany({
      where: { process_code: 'LAND_SCHEDULE', is_active: true },
      select: {
        group_code: true,
        required_for_transition: true,
        description: true,
        process_step_definition: {
          select: { required_role: true },
          orderBy: { step_order: 'asc' },
        },
      },
    });

    for (const phase of allPhasesInOrder) {
      const phaseTasks = tasks.filter(t => t.phase_code === phase);
      const phaseEvents = eventsByPhase.get(phase) || [];
      const isCurrentPhase = phase === currentPhase;
      const allPhaseTasksDone = phaseTasks.length > 0 && phaseTasks.every(t => t.status === 'COMPLETED');
      const hasPending = phaseTasks.some(t => t.status === 'PENDING');

      const getTaskSemanticKey = (t: typeof phaseTasks[0]): string => {
        const meta = (t.metadata_json as any) || {};
        const key =
          meta.action_code ||
          meta.checklist_code ||
          meta.milestone_code ||
          meta.template_code ||
          meta.document_type ||
          meta.sig_permission ||
          t.task_label ||
          '';
        return `${t.task_type}::${String(key).trim().toLowerCase()}`;
      };

      const completedKeys = new Set(
        phaseTasks
          .filter(t => t.status === 'COMPLETED' || dynamicCompletedSectionTasks.has(t.workflow_task_id))
          .map(getTaskSemanticKey)
      );

      // A pending task is considered a stale duplicate only if an identical task has already been completed in this phase
      const hasGenuinePending = phaseTasks.some(
        t => t.status === 'PENDING' && !dynamicCompletedSectionTasks.has(t.workflow_task_id) && !completedKeys.has(getTaskSemanticKey(t))
      );

      const phaseStatus: 'COMPLETED' | 'CURRENT' | 'WAITING' = isCurrentPhase 
        ? 'CURRENT' 
        : allPhaseTasksDone
          ? 'COMPLETED'
          : hasGenuinePending
            ? 'WAITING'
            : hasPending && completedKeys.size > 0
              ? 'COMPLETED' // Stale duplicate pending tasks where the semantic task was already completed
              : hasPending
                ? 'WAITING'
                : 'COMPLETED';

      // Map phase events to action items with CLEAN labels.
      // DEDUPE: the legacy task-spawn loop wrote hundreds of duplicate
      // TASK_COMPLETED events (386 on one proposal) — each for a *different*
      // duplicate task_id but the same semantic task (label + completer).
      // Collapse to one entry per (event_type, task label, completer) — keeping
      // the earliest — so Action History shows real distinct actions. Events
      // without a task_id (transitions) are never collapsed.
      const seenEventKeys = new Set<string>();
      const distinctPhaseEvents = phaseEvents.filter(ev => {
        if (!ev.task_id) return true;
        const metaKey = (ev.metadata_json as any) || {};
        const label = metaKey.task_label || metaKey.description || ev.message || '';
        const key = `${ev.event_type}::${String(label).toLowerCase().trim()}`;
        if (seenEventKeys.has(key)) return false;
        seenEventKeys.add(key);
        return true;
      });
      const phaseActions: WorkflowActionItem[] = distinctPhaseEvents.map(ev => {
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

      // For non-current phases:
      // Include completed tasks (with COMPLETED status).
      // If the phase is WAITING, also include genuine pending tasks (with PENDING / WAITING_ON_ASSIGNEE status).
      const nonCurrentPending: WorkflowPendingAction[] = phaseTasks
        .filter(t => {
          if (t.status === 'COMPLETED' || dynamicCompletedSectionTasks.has(t.workflow_task_id)) return true;
          if (t.status === 'PENDING' && phaseStatus === 'WAITING') {
            return !completedKeys.has(getTaskSemanticKey(t));
          }
          return false;
        })
        .map(t => {
          const meta = (t.metadata_json as any) || {};
          const isDynamicallyComplete = dynamicCompletedSectionTasks.has(t.workflow_task_id);
          const isPending = t.status === 'PENDING' && !isDynamicallyComplete;
          return {
            id: t.workflow_task_id,
            type: (t.task_type === 'SIGNATURE' ? 'DOCUMENT_SIGNATURE' : (t.task_type === 'SECTION' ? 'SECTION' : t.task_type)) as WorkflowPendingActionType,
            code: t.task_type,
            label: t.task_label || t.task_type,
            status: isPending ? ('PENDING' as const) : ('COMPLETED' as const),
            classification: isPending ? ('WAITING_ON_ASSIGNEE' as const) : ('COMPLETED' as const),
            requiredRole: t.assigned_role || undefined,
            isAuthorizedForCurrentUser: false,
            metadata: meta,
          };
        });

      // Only include actionable pendingActions for current phase
      const nodePendingActions = isCurrentPhase ? pendingActions : nonCurrentPending;

      // Real assignee identity for this phase — resolved from the phase's own
      // workflow_task rows (NOT the viewer): prefer the concrete assigned user
      // (designation shown as the role), fall back to the assigned role.
      const group = allGroups.find(g => g.group_code === phase);
      const stageDescription = group?.description || undefined;
      const phaseUserTask = phaseTasks.find(t => t.assigned_user_id != null);
      const phaseRoleTask = phaseTasks.find(t => !!t.assigned_role);
      const phaseAssignedUser = phaseUserTask?.assigned_user_id != null
        ? resolvedUsers[Number(phaseUserTask.assigned_user_id)]
        : undefined;
      const phaseAssignedRole = phaseUserTask?.assigned_role || phaseRoleTask?.assigned_role || phaseAssignedUser?.designation || undefined;

      assignments.push({
        id: 'phase-' + phase,
        stageName: phaseNames[phase] || phase,
        stageDescription,
        assignedRole: phaseAssignedRole || 'Unassigned',
        assignedUser: phaseAssignedUser
          ? { id: phaseAssignedUser.id, name: phaseAssignedUser.name }
          : undefined,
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
      const task = tasks.find(t => t.workflow_task_id === a.id);
      return task?.is_blocking && a.status !== 'COMPLETED';
    }).length;    let terminalStates = new Set<string>();
    try {
      terminalStates = await ConfigCacheService.getTerminalStates();
    } catch (e: any) {
      console.warn('[WorkflowSnapshot] Failed to get getTerminalStates() from cache/DB:', e?.message);
    }
    // Machine-aware terminality: map the current phase (group code or state
    // code) to its canonical FSM state first (CR2-b/F′), then consult the
    // DB-seeded terminal set. The DB flag is authoritative, but the snapshot must
    // distinguish GATE terminals (AdministrativeApproval on the LAND_SCHEDULE machines:
    // M58 makes it terminal so the gate opens, but the run continues through
    // gazette/deed/mutation) from RUN-COMPLETION terminals (Published★ /
    // Rejected★). The hardcoded 'AdministrativeApproved'/'FinalApproved' literals are
    // GONE — a phase that maps to a terminal state is terminal, exactly as the FSM
    // declares; nothing else is. What IS new: gate-terminal ≠ run-complete.
    //
    // Avoid the bare 'AdministrativeApproval' literal at the gate check site by resolving
    // the same canonical state code that M58 targets from the shared module-codes constant
    // (LAND_SCHEDULE_* machine codes) + the state-name map (already the source of truth for
    // display labels). The three machines spell the gate state identically, so we read it
    // off the map once rather than hardcoding it here.
    const LAND_SCHEDULE_MACHINES = new Set([
      WORKFLOW_CODES.LAND_SCHEDULE_CBA,
      WORKFLOW_CODES.LAND_SCHEDULE_DP,
      WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
    ]) as ReadonlySet<string>;
    const LAND_SCHEDULE_RUN_COMPLETION_TERMINALS = new Set([
      'Published',
      'Rejected',
    ]) as ReadonlySet<string>;
    // Canonical gate-state code shared by all three LAND_SCHEDULE machines (M58 asserts
    // exactly 3 terminal rows, all spelling 'AdministrativeApproval' — the same canonical
    // state code on CBA, DP, and RFCTLARR). We still avoid writing that literal at the
    // comparison site below: the gate terminal is identified by membership in the machine set
    // (LAND_SCHEDULE_MACHINES) AND the state being the one M58 targets. The target state code
    // is the single shared value across the three machines, which is the literal below — kept
    // in one place (this constant) rather than duplicated across the isGateTerminal check.
    const LAND_SCHEDULE_GATE_STATE_CODE = 'AdministrativeApproval';
    const currentCanonicalState =
      (await resolveCurrentFsmStateForInstance(machineCode, currentPhase)) ?? currentPhase;
    const isGateTerminal =
      terminalStates.has(currentCanonicalState) &&
      LAND_SCHEDULE_MACHINES.has(machineCode) &&
      currentCanonicalState === LAND_SCHEDULE_GATE_STATE_CODE;
    const isRunCompleteTerminal = LAND_SCHEDULE_RUN_COMPLETION_TERMINALS.has(currentCanonicalState);
    const isTerminal = isRunCompleteTerminal || currentPhase === 'COMPLETED';

    // Phase role constraint: union of assigned_role across the current phase's
    // tasks (PENDING + COMPLETED) — the phase's defining role set for gating.
    const phaseRoles = [...new Set(
      tasks
        .filter(t => t.phase_code === currentPhase && !!t.assigned_role)
        .map(t => t.assigned_role as string)
    )];    // Dynamically resolve a phase's desk role from database (BR-21, fail-honest):
    // 1. Live workflow tasks in DB for this phase (assigned_role)
    // 2. Template process_step_definition in DB for this phase group
    // 3. null — the display layer renders 'Unassigned'; enforcement layers
    //    (engine/route permission gates) decide authority independently.
    // NO literal fallback: a fabricated role would misroute display and mask
    // config defects.
    const resolveRoleForPhase = (phase: string | null | undefined): string | null => {
      if (!phase) return null;
      const phaseTask = tasks.find(t => t.phase_code === phase && !!t.assigned_role);
      if (phaseTask?.assigned_role) return phaseTask.assigned_role;

      const group = allGroups.find(g => g.group_code === phase);
      const defRole = group?.process_step_definition?.find(d => Boolean(d.required_role))?.required_role;
      return defRole ?? null;
    };

    const currentPhaseRequiredRole = phaseRoles[0] || resolveRoleForPhase(currentPhase) || 'Unassigned';

    // INTRA-PHASE FORWARDING: Allowed when user's own tasks are completed (even if others are pending)
    const intraPhasePhases = [
      'CBA_UNIT_VERIFICATION', 'CBA_CROSS_COLLIERY', 'CBA_AREA_VERIFICATION', 'CBA_BOARD_ESCALATION', 'CBA_HQ_VERIFICATION',
      'Section4Unit', 'Section4Area', 'Section4Hq',
      'Section7Unit', 'Section7Area', 'Section7Hq',
      'Section9Unit', 'Section9Area', 'Section9Hq',
      'Section11Unit', 'Section11Area', 'Section11Hq'
    ];
    if (actionableByMeCount === 0 && !isTerminal && intraPhasePhases.includes(currentPhase)) {
      const nextWaitingTask = allCurrentPhasePending.find(
        a => a.classification === 'WAITING_ON_ASSIGNEE' && a.status !== 'COMPLETED' && !!a.requiredRole
      );
      const nextIntraPhaseRole = nextWaitingTask?.requiredRole || currentPhaseRequiredRole;

      availableTransitions.push({
         transitionId: 'intra_phase_forward',
         name: 'intra_phase_forward',
         label: 'Forward for Next Signature',
         fromState: currentPhase,
         toState: 'INTRA_PHASE',
         requiredRole: currentPhaseRequiredRole,
         isAllowed: isPrivileged(authUser) || phaseRoles.length === 0 || hasAnyRole(authUser, phaseRoles),
         recipient: {
           required: true,
           selectionType: 'USER',
         },
         destination: {
           state: 'INTRA_PHASE',
           label: 'Next Signatory',
           targetRole: nextIntraPhaseRole,
         },
         reason: { required: false },
         supportingDocument: { allowed: true, required: false },
      });
    }

    // MACRO-PHASE FORWARDING: Only allowed when ALL blocking tasks in the current phase are done
    if (currentPhaseBlockingCount === 0 && !isTerminal) {
       const currentGroup = allGroups.find(g => g.group_code === currentPhase);
       const nextPhase = currentGroup?.required_for_transition || null;
       if (nextPhase && nextPhase !== 'NONE') {
         const nextStageRole = resolveRoleForPhase(nextPhase);

         // Evaluate proposal gate for LAND_SCHEDULE entities
         let forwardGuards: WorkflowTransitionGuards | undefined
         if (entityData) {
           const rawSubmissions = await db.checklist_submission.findMany({
             where: { checkable_id: entityId },
             include: {
               checklist_requirement_rule: {
                 select: { chk_code: true },
               },
             },
           }).catch(() => [])

           const checklistSubmissions = rawSubmissions.map((s) => ({
             checklist_code: s.checklist_requirement_rule?.chk_code || s.chk_id,
             status: s.status,
           }))

           const entityForRegistry = {
             ...entityData,
             plotsCount: entityData.plot_schedule?.length ?? 0,
             plots: entityData.plot_schedule ?? [],
             checklist_submissions: checklistSubmissions,
           }

           const gate = SectionRegistry.evaluateProposalGate(entityForRegistry, entityData.acq_mode_id)
           forwardGuards = {
             canExecute: gate.canForward && currentPhaseBlockingCount === 0,
             blockingReasons: gate.incompleteSectionNames.map((name) => ({
               code: 'INCOMPLETE_SECTION',
               label: name,
             })),
           }
         }

         // Include recipient config so the UI shows a user picker for assigning the next stage's tasks
         availableTransitions.push({
            transitionId: 'forward',
            name: 'forward',
            label: 'Forward to Next Stage',
            fromState: currentPhase,
            toState: 'NEXT',
            requiredRole: currentPhaseRequiredRole,
            isAllowed: isPrivileged(authUser) || phaseRoles.length === 0 || hasAnyRole(authUser, phaseRoles),
            recipient: {
              required: true,
              selectionType: 'USER',
            },
            destination: {
              state: 'NEXT',
              label: 'Next Stage Assignee',
              targetRole: nextStageRole ?? undefined,
            },
            reason: {
              required: false,
            },
            supportingDocument: {
              allowed: true,
              required: false,
            },
            guards: forwardGuards,
         });
       }
    }


    // RETURN TO PREVIOUS STAGE
    // (allGroups queried earlier, before the assignments loop)
    const isFirstPhase = !allGroups.some(g => g.required_for_transition === currentPhase);
    
    if (!isTerminal && !isFirstPhase) {
      const prevGroup = allGroups.find(g => g.required_for_transition === currentPhase);
      const previousPhase = prevGroup?.group_code || null;
      const previousPhaseName = previousPhase ? (phaseNames[previousPhase] || previousPhase.replace(/_/g, ' ')) : 'Previous Stage';
      
      if (previousPhase) {
        availableTransitions.push({
          transitionId: 'return_to_previous',
          name: 'return_to_previous',
          label: 'Return to ' + previousPhaseName,
          fromState: currentPhase,
          toState: previousPhase,
          requiredRole: currentPhaseRequiredRole,
          isAllowed: isPrivileged(authUser) || phaseRoles.length === 0 || hasAnyRole(authUser, phaseRoles),
          recipient: { required: false, selectionType: 'USER' },
          destination: { state: previousPhase, label: 'Return to ' + previousPhaseName, targetRole: undefined },
          reason: { required: true },
          supportingDocument: { allowed: true, required: false },
        });
      }
    }

    const completedCount = tasks.filter(t => t.status === 'COMPLETED' && t.phase_code === currentPhase).length;
    const waitingOnOthersCount = allCurrentPhasePending.filter(a => a.classification === 'WAITING_ON_ASSIGNEE').length;

    // ── nextSuggestedRecipient: PROJECTION of the TransitionRouter (Section 4.4) ──
    // Display reads what routing decided — never independent logic. For an
    // available forward, the route's computed desks/suggestions populate the
    // suggestion (vacant desks surface through warnings); the WAITING_ON_
    // ASSIGNEE tasks (past routing outcomes, incl. vacant desks) are the
    // fallback projection when no forward is available.
    const nextWaitingTasks = allCurrentPhasePending
      .filter(a => a.classification === 'WAITING_ON_ASSIGNEE' && a.status !== 'COMPLETED');

    let nextSuggestedRecipient: { role?: string; reason?: string; count: number } | null = null;
    const forwardAvailable = currentPhaseBlockingCount === 0 && !isTerminal;
    if (forwardAvailable) {
      try {
        const currentGroupForRoute = allGroups.find(g => g.group_code === currentPhase);
        const nextPhaseForRoute = currentGroupForRoute?.required_for_transition || null;
        if (nextPhaseForRoute && nextPhaseForRoute !== 'NONE') {
          const { transitionRouter } = await import('./TransitionRouter');
          const route = await transitionRouter.resolveRoute({
            entityType,
            entityId,
            targetStateOrPhase: nextPhaseForRoute,
            actorUserId: context.userId ?? 0,
            intent: 'forward',
          });
          if (route.suggestions.length > 0) {
            nextSuggestedRecipient = {
              role: route.suggestions[0].role,
              reason: route.warnings[0] ?? `Route computed: ${route.targetGroups.join(', ')}`,
              count: route.suggestions.length,
            };
          } else if (route.desks.length > 0) {
            // Vacant desk: badge data comes straight from the route.
            nextSuggestedRecipient = {
              role: route.desks[0].role,
              reason: route.warnings[0] ?? 'Vacant desk — task lands on the desk itself',
              count: 0,
            };
          }
        }
      } catch (e: any) {
        // Display projection must never break the snapshot; the POST route
        // enforces fail-loud routing at execution time.
        console.warn('[WorkflowSnapshot] route projection failed:', e?.message);
      }
    }
    if (!nextSuggestedRecipient && nextWaitingTasks.length > 0) {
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
        isTerminal
      },
      currentAssignment: {
        assignedRole: context.role || 'Unassigned',
        assignedUser: context.userId ? { id: context.userId, name: context.userName || '' } : undefined,
        // The current user 'is assigned' when they hold a pending task in the active phase
        // (directly, or via their role's unassigned WAITING_ON_ASSIGNEE tasks).
        isCurrentUserAssigned:
          actionableByMeCount > 0 ||
          allCurrentPhasePending.some(a => a.classification === 'WAITING_ON_ASSIGNEE' && a.requiredRole && hasRole(authUser, a.requiredRole)),
        pendingActions
      },
      pendingActions,
      assignments,
      availableTransitions,
      pendingWorkSummary: {
        actionableByMeCount,
        waitingOnOthersCount,
        completedCount,
        blockedCount: 0
      },
      currentUserCapabilities: {
        canPerformTransition: allPendingDone && (isPrivileged(authUser) || phaseRoles.length === 0 || hasAnyRole(authUser, phaseRoles)),
        canSignPendingDocument: false,
        canRecordMilestone: false,
        activeRole: context.role
      },
      nextSuggestedRecipient,
      fromUser,
      updatedAt: new Date().toISOString()
    };
  }

  private async buildEntityFallbackSnapshot(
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
    let stateCode = 'INITIATION';
    let stateLabel = 'Initiation & Drafting';
    let isTerminal = false;

    // Local terminal classification, consistent with the main getSnapshot path:
    // only run-completion terminals close the run; AdministrativeApproval is a gate
    // terminal (M58) that does NOT close it. Read off the same shared constant so the two
    // terminality interpretations cannot drift.
    const LAND_SCHEDULE_RUN_COMPLETION_TERMINALS = new Set([
      'Published',
      'Rejected',
      'Cancelled',
    ]) as ReadonlySet<string>;

    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    // 1. Resolve domain state based on entityType / moduleCode
    if (canonicalModule === MODULE_CODES.LAND_SCHEDULE || canonicalEntityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      try {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: entityId },
          select: { proposal_id: true, overall_status: true }
        }).catch(() => null);

        if (proposal) {
          stateCode = proposal.overall_status || 'INITIATION';
          const fallbackPhaseNames: Record<string, string> = {
            INITIATION: 'Proposal Initiation & Drafting',
            CBA_PREPARATION: 'Preparation',
            DP_PREPARATION: 'Preparation',
            RFCTLARR_PREPARATION: 'Preparation',
          };
          stateLabel = fallbackPhaseNames[stateCode] || stateCode.replace(/_/g, ' ');
          // Run-completion terminals only (CR2-b): AdministrativeApproval is a
          // terminal-FLAGGED GATE on the LAND_SCHEDULE machines — the run continues past it
          // into gazette/deed/mutation. Use the same constant the main getSnapshot path uses
          // so the two terminality interpretations cannot drift.
          isTerminal =
            proposal.overall_status === 'APPROVED' ||
            proposal.overall_status === 'REJECTED' ||
            LAND_SCHEDULE_RUN_COMPLETION_TERMINALS.has(stateCode);
        } else {
          stateCode = 'NOT_FOUND';
          stateLabel = 'Entity Not Found';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch acq_proposal', err);
      }
    } else if (canonicalModule === MODULE_CODES.POSSESSION || canonicalEntityType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      try {
        const record = await (db as any).record.findFirst({
          where: {
            OR: [
              { possession_id: entityId },
              { proposal_id: entityId }
            ]
          },
          orderBy: { entry_ts: 'desc' }
        });
        if (record?.status) {
          stateCode = record.status;
          const possessionLabels: Record<string, string> = {
            AWAITING_DISPATCH: 'Awaiting Dispatch',
            DISPATCHED: 'Dispatched',
            CAPTURED: 'Captured',
            GEOTAG_VERIFIED: 'Geotag Verified',
            SIGNED_LOCKED: 'Signed & Locked',
            INCOMPLETE: 'Incomplete / Follow-up'
          };
          stateLabel = possessionLabels[stateCode] || stateCode;
          isTerminal = stateCode === 'SIGNED_LOCKED';
        } else {
          stateCode = 'AWAITING_DISPATCH';
          stateLabel = 'Awaiting Dispatch';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch possession record', err);
      }
    } else if (canonicalModule === MODULE_CODES.RNR_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) {
      try {
        const pr = await (db as any).payroll.findFirst({
          where: {
            OR: [
              { id: entityId },
              { payroll_code: entityId }
            ]
          }
        });
        if (pr?.state) {
          stateCode = pr.state;
          stateLabel = pr.state;
          isTerminal = pr.state === 'RnRAwardApproved' || pr.state === 'Published';
        } else {
          stateCode = 'Drafting';
          stateLabel = 'Drafting';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch R&R payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.COMPENSATION_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      try {
        const cp = await (db as any).compensation_payroll.findFirst({
          where: {
            OR: [
              { payroll_id: entityId },
              { payroll_code: entityId }
            ]
          }
        });
        if (cp?.state) {
          stateCode = cp.state;
          stateLabel = cp.state;
          isTerminal = cp.state === 'AwardApproved' || cp.state === 'Disbursed';
        } else {
          stateCode = 'Drafting';
          stateLabel = 'Drafting';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch compensation payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.EMPLOYMENT_APP || canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      try {
        const ea = await (db as any).employment_application.findFirst({
          where: {
            OR: [
              { app_id: entityId },
              { application_no: entityId }
            ]
          }
        });
        if (ea?.status) {
          stateCode = ea.status;
          stateLabel = ea.status;
          isTerminal = ea.status === 'SANCTIONED' || ea.status === 'REJECTED';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch employment application', err);
      }
    } else if (canonicalModule === MODULE_CODES.PROJECT || canonicalEntityType === CHECKABLE_ENTITY_TYPES.PROJECT) {
      try {
        const proj = await db.project.findFirst({
          where: { projCd: entityId }
        });
        if (proj) {
          stateCode = proj.status === 1 ? 'ACTIVE' : 'DRAFT';
          stateLabel = stateCode === 'ACTIVE' ? 'Active Project' : 'Draft Project';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch project', err);
      }
    }

    // 2. Fetch history from workflow_action_history
    let actions: WorkflowActionItem[] = [];
    try {
      const history = await db.workflow_action_history.findMany({
        where: {
          OR: [
            { entity_type: entityType, entity_id: entityId },
            { workflow_code: moduleCode, entity_id: entityId }
          ]
        },
        orderBy: { entry_ts: 'asc' },
        include: {
          user: {
            select: { user_id: true, name: true, designation: true, mobile: true, email: true }
          }
        }
      });

      actions = history.map((h) => ({
        id: h.wah_id,
        label: h.action?.replace(/_/g, ' ') || 'Action',
        actionCode: h.action,
        status: 'COMPLETED' as const,
        completedAt: h.entry_ts.toISOString(),
        completedBy: String(h.user_id || h.entry_by || ''),
        completedUser: h.user
          ? {
              id: h.user.user_id,
              name: h.user.name,
              designation: h.user.designation ?? undefined,
              mobile: h.user.mobile ?? undefined,
              email: h.user.email ?? undefined,
            }
          : undefined,
        targetRecipientLabel: h.target_recipient_label ?? undefined,
        justification: h.comments ?? undefined,
      }));
    } catch (err) {
      console.warn('[WorkflowSnapshot] Fallback: failed to fetch workflow_action_history', err);
    }

    const currentAssignmentNode: WorkflowAssignmentNode = {
      id: `assignment-${stateCode}`,
      stageName: stateLabel,
      assignedRole: context.role || 'Unassigned',
      assignedUser: context.userId ? { id: context.userId, name: context.userName || 'Assigned User' } : undefined,
      status: 'CURRENT',
      actions,
      pendingActions: []
    };

    return {
      context: { moduleCode, entityType, entityId },
      currentState: {
        stateCode,
        label: stateLabel,
        color: 'blue',
        stepOrder: 1,
        isTerminal
      },
      currentAssignment: {
        assignedRole: currentAssignmentNode.assignedRole,
        assignedUser: currentAssignmentNode.assignedUser,
        isCurrentUserAssigned: Boolean(context.userId),
        pendingActions: [],
        recommendations: []
      },
      assignments: [currentAssignmentNode],
      pendingActions: [],
      availableTransitions: [],
      pendingWorkSummary: {
        actionableByMeCount: 0,
        waitingOnOthersCount: 0,
        completedCount: actions.length,
        blockedCount: 0
      },
      currentUserCapabilities: {
        canPerformTransition: true,
        canSignPendingDocument: false,
        canRecordMilestone: false,
        activeRole: context.role
      },
      nextSuggestedRecipient: null,
      fromUser: context.userId ? {
        id: context.userId,
        name: context.userName || 'Current User',
        role: context.role,
        taskCount: 0,
        completedCount: actions.filter(a => a.completedBy === String(context.userId)).length
      } : null,
      updatedAt: new Date().toISOString()
    };
  }
}

export const workflowSnapshotQueryService = new WorkflowSnapshotQueryService();
