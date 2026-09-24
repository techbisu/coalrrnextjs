'use client';

import * as React from 'react';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Paperclip,
  Download,
  MessageSquare,
  FileSignature,
  Award,
  ChevronRight,
  ShieldCheck,
  User,
  ArrowRight,
  Sparkles,
  Lightbulb,
  AlertTriangle,
  Lock,
  ChevronDown,
  ChevronUp,
  Undo,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot';
import { UserInfoBadge } from './UserInfoBadge';
import type { WorkflowPendingAction, WorkflowAssignmentNode } from '@/core/workflow/types/snapshot.types';

export interface WorkflowTimelineFeedProps {
  moduleCode: string; // e.g. MODULE_CODES.LAND_SCHEDULE ('LAND_SCHEDULE')
  entityType: string; // e.g. CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ('acq_land_schedule')
  entityId: string;
  userRole?: string;
  maxHeight?: number | string;
  className?: string;
  onExecuteAction?: (action: WorkflowPendingAction) => void;
  onRecordMilestone?: () => void;
  onSignDocument?: () => void;
  onExecuteTransition?: (transition: any) => void;
}

export function WorkflowTimelineFeed({
  moduleCode,
  entityType,
  entityId,
  userRole,
  maxHeight = 650,
  className = '',
  onExecuteAction,
  onRecordMilestone,
  onSignDocument,
  onExecuteTransition,
}: WorkflowTimelineFeedProps) {

  const { data: snapshot, isLoading, isError, refetch } = useWorkflowSnapshot(
    moduleCode,
    entityType,
    entityId,
    userRole
  );

  if (isLoading) {
    return (<Card className="p-4 space-y-4"><Skeleton className="h-6 w-1/3" /><Skeleton className="h-24 w-full" /></Card>);
  }

  if (isError || !snapshot) {
    return (
      <div className="p-4 rounded-lg bg-destructive-soft50 text-destructive-soft-foreground border border-destructive200 text-sm flex items-center justify-between">
        <span>Failed to load workflow timeline snapshot.</span>
        <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
      </div>
    );
  }

  const { currentState, currentAssignment, assignments } = snapshot;

  // Flatten ALL actions from ALL assignments
  const allActions: Array<{ id: string; label: string; action?: string; completedUser?: { id?: string | number; name?: string; designation?: string }; completedAt?: string; targetRecipientLabel?: string; justification?: string }> = [];
  for (const a2 of assignments) { if (a2.actions) allActions.push(...a2.actions); }
  allActions.sort((a2, b) => { if (!a2.completedAt || !b.completedAt) return 0; return new Date(a2.completedAt).getTime() - new Date(b.completedAt).getTime(); });

  // Group by user
  const userGroups: { userId: string; userName: string; designation: string; initials: string; actions: typeof allActions }[] = [];
  const userMap = new Map<string, number>();
  for (const act of allActions) {
    const uid = String(act.completedUser?.id || act.completedUser?.name || "unknown");
    if (!userMap.has(uid)) {
      userMap.set(uid, userGroups.length);
      const name = act.completedUser?.name || "Unknown";
      userGroups.push({ userId: uid, userName: name, designation: act.completedUser?.designation || "", initials: name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase(), actions: [] });
    }
    userGroups[userMap.get(uid)!].actions.push(act);
  }

  const allPending: WorkflowPendingAction[] = [...(currentAssignment?.pendingActions || [])];
  
  const assignedUser = currentAssignment?.assignedUser;
  const assignedRole = currentAssignment?.assignedRole;

  return (
    <Card className={cn("border shadow-sm bg-card overflow-hidden", className)}>
      <CardHeader className="pb-3 bg-muted/50 dark:bg-muted/50 border-b border-border dark:border-border flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-success" />
          <CardTitle className="text-sm font-semibold text-foreground dark:text-foreground">Workflow Timeline & Action Feed</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-semibold px-2.5 py-0.5" style={{ backgroundColor: snapshot.currentState.color ? "#ecfdf5" : "#f1f5f9" }}>{currentState.label}</Badge>
          <Badge variant="secondary" className="text-xs font-mono">{moduleCode}</Badge>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-6 overflow-y-auto" style={{ maxHeight }}>

        {/* ASSIGNED USER */}
        {assignedUser && (
          <div className="text-xs text-muted-foreground flex items-center gap-2 font-medium">
            <span className="text-muted-foreground">Assigned to:</span>
            <UserInfoBadge user={assignedUser} role={assignedRole} />
          </div>
        )}

        {/* PENDING TASKS */}
        {allPending.length > 0 && (() => {
          const remaining = allPending.filter(p => p.status !== "COMPLETED").length;
          const hasActionable = allPending.some(p => p.classification === "ACTIONABLE_BY_ME");
          const allDone = remaining === 0;
          return (
            <div className={cn("p-3 rounded-lg space-y-2.5", allDone ? "bg-success-soft/40" : hasActionable ? "bg-warning-soft/40" : "bg-info-soft/40")}>
              <div className={cn("text-xs font-bold flex items-center gap-1.5 uppercase tracking-wide", allDone ? "text-success-soft-foreground900" : hasActionable ? "text-warning-soft-foreground" : "text-info")}>
                {allDone ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : hasActionable ? <Clock className="w-3.5 h-3.5 text-warning" /> : <User className="w-3.5 h-3.5 text-info" />}
                {allDone ? "All Stage Tasks Completed" : hasActionable ? "Pending Stage Tasks (" + remaining + " Remaining)" : "Pending Stage Tasks (Awaiting Assignee)"}
              </div>
              <div className="space-y-2 pl-1">
                {allPending.map(p => {
                  const isDone = p.classification === "COMPLETED" || p.status === "COMPLETED";
                  const isActionable = p.classification === "ACTIONABLE_BY_ME";
                  return (
                    <div key={p.id} className={cn("flex items-center gap-2 text-xs py-0.5", isDone ? "text-success-soft-foreground" : isActionable ? "text-foreground font-medium" : "text-muted-foreground")}>
                      {isDone ? <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" /> : isActionable ? <Clock className="w-3.5 h-3.5 text-warning shrink-0 animate-pulse" /> : <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                      <span className={cn("font-semibold", isDone && "text-success-soft-foreground")}>{p.label}</span>
                      {isActionable && <Badge className="bg-warning-soft text-warning-soft-foreground border-warning text-xs px-1.5 py-0 font-semibold ml-auto">Action Required by You</Badge>}
                      
                      {isActionable && p.type === "MILESTONE" && <div className="ml-6"><Button size="sm" variant="outline" className="h-7 px-2.5 text-xs font-semibold bg-white hover:bg-info-soft text-info-soft-foreground border-info" onClick={() => onRecordMilestone?.()}><Award className="w-3 h-3 mr-1.5" /> Record Milestone</Button></div>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* USER-WISE GROUPED ACTION HISTORY */}
        {userGroups.length > 0 && (
          <div className="space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action History ({allActions.length})</div>
            {userGroups.map((group, gi) => (
              <div key={"ug-" + group.userId + "-" + gi} className="border border-border dark:border-border rounded-lg overflow-hidden">
                <div className="flex items-center gap-2.5 px-3 py-2 bg-muted/80 dark:bg-muted/50 border-b border-border dark:border-border">
                  <div className="w-7 h-7 rounded-full bg-success-soft dark:bg-success-soft900/50 flex items-center justify-center text-xs font-bold text-success-soft-foreground dark:text-success-soft-foreground shrink-0">{group.initials}</div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-foreground dark:text-foreground truncate">{group.userName}</div>
                    {group.designation && <div className="text-xs text-muted-foreground dark:text-muted-foreground">{group.designation}</div>}
                  </div>
                  <Badge variant="secondary" className="text-xs font-mono ml-auto">{group.actions.length} action{group.actions.length !== 1 ? "s" : ""}</Badge>
                </div>
                <div className="px-3 py-2 space-y-1.5">
                  {group.actions.map(act => {
                    const isFwd = (act.label && act.label.toLowerCase().includes("forward")) || (act.action && act.action.toLowerCase().includes("forward"));
                    const isRet = (act.label && (act.label.toLowerCase().includes("return") || act.label.toLowerCase().includes("reject"))) || (act.action && (act.action.toLowerCase().includes("return") || act.action.toLowerCase().includes("reject")));
                    return (
                      <div key={act.id} className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2 text-[13px] leading-snug">
                          {isRet ? <Undo className="w-4 h-4 text-brand shrink-0" /> : isFwd ? <ArrowRight className="w-4 h-4 text-info shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-success shrink-0" />}
                          <span className="font-medium text-foreground dark:text-foreground truncate">{act.label || act.action || "Workflow Action"}</span>
                          {act.targetRecipientLabel && <span className="text-xs text-info-soft-foreground dark:text-info-soft-foreground shrink-0">→ {act.targetRecipientLabel}</span>}
                          {act.completedAt && <span className="text-xs text-muted-foreground dark:text-muted-foreground shrink-0 ml-auto">{new Date(act.completedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}
                        </div>
                        {act.justification && <div className="pl-6 text-xs text-muted-foreground dark:text-muted-foreground italic flex items-start gap-1.5"><MessageSquare className="w-3 h-3 text-muted-foreground shrink-0 mt-0.5" /><span>“{act.justification}”</span></div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {allActions.length === 0 && allPending.length === 0 && <div className="text-center py-8 text-muted-foreground text-sm italic">No workflow activity recorded yet.</div>}
      </CardContent>
    </Card>
  );
}
