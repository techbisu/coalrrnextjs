'use client';

/**
 * VerticalPhaseTimeline — Beautiful vertical phase timeline for M2 workflow.
 *
 * Features:
 *  - Phase-grouped vertical timeline with clear phase headers
 *  - Prominent vertical connector line between all events
 *  - Current stage highlighted with active badge
 *  - User action + time + justification + attachments per event
 *  - Forward/return transition badges with from → state
 *  - Dossier seal cryptographic verification cards
 *  - Card-styled layout matching shadcn/ui design system
 *  - Responsive layout, no horizontal scroll bars
 *  - Built entirely on shadcn/ui primitives
 */

import * as React from 'react';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Clock,
  CheckCircle2,
  ArrowRight,
  Paperclip,
  Download,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Check,
  Lock,
  AlertCircle,
  AlertTriangle,
  FileCheck,
  FileText,
  Eye,
  Shield,
  Loader2,
  Undo2,
  GitBranch,
  History,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Avatar, AvatarFallback } from '@/shared/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { timeAgo, formatDate } from '@/lib/utils/formatters';
import { cn } from '@/lib/utils';
import { useAppTranslation } from '@/localization/hooks/useAppTranslation';
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { UserInfoBadge } from '../UserInfoBadge';

export interface StageStep {
  code: string;
  label: string;
  status: 'done' | 'current' | 'pending' | 'skipped';
  order?: number;
  description?: string;
}

export interface WorkflowActionHistoryItem {
  id: string;
  processId?: string;
  action: string;
  fromState?: string;
  toState?: string;
  actorId?: number;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  justification?: string;
  recommendation?: string | null;
  inReplyTo?: string | null;
  meta?: Record<string, any> | null;
  createdAt: string | Date;
  attachment?: {
    id: string;
    original_name: string;
    status?: string;
  } | null;
  attachments?: Array<{
    id: string;
    file_id?: string;
    original_name: string;
    fileSizeKb?: number;
    status?: string;
  }>;
}

export type WorkflowHistoryItem = WorkflowActionHistoryItem;

export interface ParallelReviewTask {
  review_task_id: string;
  role: string;
  status: string;
  entry_ts: string;
}

export interface VerticalPhaseTimelineProps {
  processId?: string;
  entityType?: string;
  entityId?: string;
  flowCode?: string;
  moduleCode?: string;
  userRole?: string;
  stages?: StageStep[] | any[];
  maxHeight?: number | string;
  defaultOpen?: boolean;
  className?: string;
  onDownloadFile?: (fileId: string) => void;
  onExecuteTransition?: (transition: any) => void;
  onSelectTab?: (tab: 'checklist' | 'plots' | 'milestones' | any) => void;
}

function formatDateHeader(dateStr?: string | Date): string {
  if (!dateStr) return 'Current Active Stage';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(dateStr);
  }
}

function formatTimeLabel(dateStr?: string | Date): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
}

function getInitials(name?: string): string {
  if (!name) return 'OFF';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
}

function getActionConfig(action: string) {
  const act = (action || '').toUpperCase();
  if (act === 'DOSSIER_SEALED') {
    return {
      icon: Lock,
      iconClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500/30',
      badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
      label: 'Dossier Sealed',
    };
  }
  if (act.includes('REJECT')) {
    return {
      icon: AlertTriangle,
      iconClass: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-500/30',
      badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      label: 'Stage Rejected',
    };
  }
  if (act === 'RETURN') {
    return {
      icon: Undo2,
      iconClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-500/30',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      label: 'Stage Returned',
    };
  }
  if (act.includes('REVIEW') || act === 'ADVISORY_RESPONSE') {
    return {
      icon: Shield,
      iconClass: 'text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 border-purple-500/30',
      badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
      label: act === 'REQUEST_REVIEW' ? 'Advisory Review' : 'Advisory Response',
    };
  }
  return {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    label: act.replace(/_/g, ' '),
  };
}

export function VerticalPhaseTimeline({
  processId,
  entityType,
  entityId,
  flowCode,
  moduleCode,
  userRole = 'unit_office',
  stages = [],
  maxHeight = 650,
  defaultOpen = true,
  className = '',
  onDownloadFile,
  onExecuteTransition,
  onSelectTab,
}: VerticalPhaseTimelineProps) {
  const t = useAppTranslation('workflow');
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const effectiveModule = moduleCode || flowCode || '';
  const effectiveEntityType =
    entityType || (moduleCode ? moduleCode.toLowerCase() : CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE);
  const effectiveEntityId = entityId || '';

  const { data: headerResponse } = useQuery<{ data: any }>({
    queryKey: ['workflow-header', effectiveEntityType, effectiveEntityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/header-summary?entityType=${encodeURIComponent(effectiveEntityType)}&entityId=${encodeURIComponent(
          effectiveEntityId
        )}`
      );
      if (!res.ok) return null;
      return res.json();
    },
    enabled: Boolean(effectiveEntityType && effectiveEntityId && stages.length === 0),
    staleTime: 15 * 1000,
  });

  const { data: snapshot } = useWorkflowSnapshot(effectiveModule, effectiveEntityType, effectiveEntityId, userRole);

  const resolvedFlowCode = flowCode || headerResponse?.data?.flowCode || effectiveModule || '';
  const resolvedCurrentState =
    headerResponse?.data?.currentState?.stateCode || snapshot?.currentState?.stateCode || '';

  const { data: statesResponse } = useQuery<{
    states: Array<{
      state_code: string;
      label: string;
      step_order: number;
      is_terminal: boolean;
      phase_category?: string;
    }>;
  }>({
    queryKey: ['workflow-states', resolvedFlowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${encodeURIComponent(resolvedFlowCode)}`);
      if (!res.ok) return { states: [] };
      return res.json();
    },
    enabled: Boolean(resolvedFlowCode && stages.length === 0),
    staleTime: 60 * 1000,
  });

  const effectiveStages = useMemo(() => {
    if (stages && stages.length > 0) return stages;
    const rawStates = statesResponse?.states || [];
    if (rawStates.length === 0) return [];

    const filtered = rawStates.filter((s) => {
      if (s.state_code === resolvedCurrentState) return true;
      const codeLower = s.state_code.toLowerCase();
      if (codeLower.includes('reject') || codeLower.includes('limitbreach')) return false;
      return true;
    });

    const currIdx = filtered.findIndex((s) => s.state_code === resolvedCurrentState);
    const effectiveCurrIdx = currIdx >= 0 ? currIdx : 0;

    return filtered.map((s, idx) => {
      let status: 'done' | 'current' | 'pending' = 'pending';
      if (idx < effectiveCurrIdx) status = 'done';
      else if (idx === effectiveCurrIdx) status = 'current';
      return {
        code: s.state_code,
        label: s.label || s.state_code,
        status,
        phase_category: s.phase_category,
      };
    });
  }, [stages, statesResponse?.states, resolvedCurrentState]);

  const queryParams = new URLSearchParams();
  if (processId) queryParams.set('processId', processId);
  if (effectiveEntityType) queryParams.set('entityType', effectiveEntityType);
  if (effectiveEntityId) queryParams.set('entityId', effectiveEntityId);
  if (effectiveModule) queryParams.set('flowCode', effectiveModule);

  const { data, isLoading, isError, error } = useQuery<{
    history: any[];
    parallelTasks?: ParallelReviewTask[];
  }>({
    queryKey: [
      'workflow-history',
      processId,
      effectiveEntityType,
      effectiveEntityId,
      effectiveModule,
    ],
    queryFn: async () => {
      if (processId || (effectiveEntityType && effectiveEntityId)) {
        try {
          const res = await fetch(`/api/workflow/spine/history?${queryParams.toString()}`);
          if (res.ok) {
            const json = await res.json();
            const items = json.data || json.history || [];
            return {
              history: items,
              parallelTasks: json.parallelTasks || [],
            };
          }
        } catch {
          // Fall through to module endpoint
        }
      }
      if (effectiveModule && effectiveEntityId) {
        const res = await fetch(`/api/workflow/${effectiveModule}/${effectiveEntityId}/history`);
        if (res.ok) {
          const json = await res.json();
          return {
            history: json.history || json.data || [],
            parallelTasks: json.parallelTasks || [],
          };
        }
      }
      return { history: [], parallelTasks: [] };
    },
    enabled: Boolean(
      processId || (effectiveEntityType && effectiveEntityId) || (effectiveModule && effectiveEntityId)
    ),
    staleTime: 10 * 1000,
  });

  if (isLoading) {
    return (
      <Card className="overflow-hidden border-border/80 shadow-sm">
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>Loading timeline...</span>
          </div>
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="overflow-hidden border-destructive/30 bg-destructive-soft shadow-sm">
        <CardContent className="p-4 flex items-center gap-2 text-xs text-destructive-soft-foreground">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          <span>{(error as Error)?.message || 'Failed to load workflow history'}</span>
        </CardContent>
      </Card>
    );
  }

  const rawItems = data?.history || [];
  const parallelTasks = data?.parallelTasks || [];

  const normalizedItems: WorkflowActionHistoryItem[] = rawItems.map((item: any, idx: number) => {
    const meta = item.meta ? (typeof item.meta === 'string' ? JSON.parse(item.meta) : item.meta) : null;
    const fromState = item.fromState || item.from_state || '';
    const toState = item.toState || item.to_state || '';
    const action = item.action || 'STAGE_TRANSITION';
    const actorName =
      item.actorName ||
      item.user?.name ||
      item.user_name_label ||
      (item.actorId ? `User #${item.actorId}` : 'Authorized Officer');
    const actorEmail = item.actorEmail || item.user?.email;
    const actorRole =
      meta?.targetRole ||
      meta?.actorRole ||
      item.user?.designation ||
      item.user_role_label ||
      'Officer';
    const justification = item.justification || item.comments || '';
    const recommendation =
      item.recommendation ||
      (typeof item.recommendations_json === 'string' ? item.recommendations_json : null);
    const createdAt = item.createdAt || item.entry_ts || new Date();
    const rawAtts = item.attachments || meta?.attachments || [];
    const supportingFileId = meta?.supportingFileId;
    const itemAttachments: Array<{
      id: string;
      file_id?: string;
      original_name: string;
      fileSizeKb?: number;
      status?: string;
    }> = [
      ...(Array.isArray(rawAtts)
        ? rawAtts.map((a: any) => ({
            id: String(a.fileId || a.file_id || a.id),
            file_id: String(a.file_id || a.fileId || a.id),
            original_name:
              a.fileName ||
              a.file_name ||
              a.original_name ||
              a.file_record?.original_name ||
              'Supporting Document',
            fileSizeKb: a.fileSizeKb || a.file_size_kb,
            status: 'ACTIVE',
          }))
        : []),
      ...(supportingFileId &&
      !rawAtts.some((a: any) => (a.fileId || a.file_id || a.id) === supportingFileId)
        ? [
            {
              id: String(supportingFileId),
              file_id: String(supportingFileId),
              original_name: meta?.fileName || 'Supporting Document',
              status: 'ACTIVE',
            },
          ]
        : []),
      ...(item.attachment &&
      !rawAtts.some((a: any) => a.id === item.attachment.id)
        ? [item.attachment]
        : []),
    ];
    const primaryAttachment = itemAttachments[0] || null;

    return {
      id: String(item.id || item.wah_id || idx),
      processId: item.processId || item.process_id,
      action,
      fromState,
      toState,
      actorId: item.actorId || item.actor_id || item.user_id,
      actorName,
      actorEmail,
      actorRole,
      justification,
      recommendation,
      inReplyTo: item.inReplyTo || item.in_reply_to,
      meta,
      createdAt,
      attachment: primaryAttachment,
      attachments: itemAttachments,
    };
  });

  const currentIndex = Math.max(effectiveStages.findIndex((s: any) => s.status === 'current'), 0);
  const currentStageObj = effectiveStages[currentIndex];
  const pendingActions = snapshot?.currentAssignment?.pendingActions || [];
  const availableTransitions = snapshot?.availableTransitions || [];

  const phaseGroups = normalizedItems.reduce((acc, item) => {
    const phase = item.toState || item.fromState || 'Drafting';
    if (!acc[phase]) acc[phase] = [];
    acc[phase].push(item);
    return acc;
  }, {} as Record<string, WorkflowActionHistoryItem[]>);

  const orderedPhases = effectiveStages.map((s) => s.code).filter((code) => phaseGroups[code]);
  const remainingPhases = Object.keys(phaseGroups).filter(
    (code) => !effectiveStages.some((s) => s.code === code)
  );
  const allOrderedPhases = [...orderedPhases, ...remainingPhases];

  const currentDateHeader = formatDateHeader(new Date());

  return (
    <div className="w-full">
      {isOpen && (
        <div className="space-y-6">
          {/* HQ Parallel Review Clearance Status */}
          {parallelTasks.length > 0 && (
            <Card className="p-3 rounded-lg bg-muted border border-border/60 text-xs space-y-2">
              <CardHeader className="p-0 pb-1">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <GitBranch className="w-3.5 h-3.5 text-primary" />
                  HQ Parallel Vetting Clearance Status:
                </div>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                <div className="flex flex-wrap gap-2">
                  {parallelTasks.map((task) => (
                    <span
                      key={task.review_task_id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${task.status === 'approved'
                        ? 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground'
                        : task.status === 'rejected'
                        ? 'bg-destructive-soft text-destructive-soft-foreground border-destructive/30 dark:bg-destructive-soft/40 dark:text-destructive-soft-foreground'
                        : 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground'
                      }`}
                    >
                      <span className="font-semibold">{task.role.replace(/_/g, ' ')}:</span>
                      <span className="capitalize">
                        {task.status === 'approved' ? 'Cleared' : task.status}
                      </span>
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Vertical Phase Timeline - Compact */}
          <div className="space-y-0">
            {/* All events as compact vertical list */}
            <div className="relative pl-8 mb-4">
              <div className="absolute left-2 top-0 bottom-0 w-0.5 bg-muted dark:bg-muted/60" />

              {allOrderedPhases.length > 0 ? (
                allOrderedPhases.flatMap((phaseCode) => {
                  const phaseItems = phaseGroups[phaseCode] || [];
                  return phaseItems.map((item) => {
                    const config = getActionConfig(item.action);
                    const Icon = config.icon;
                    const formattedTime = formatTimeLabel(item.createdAt);
                    const isDossierSealed = item.action.toUpperCase() === 'DOSSIER_SEALED';
                    const supportingFileId =
                      item.attachment?.id || item.meta?.supportingFileId || item.meta?.fileId;
                    const initials = getInitials(item.actorName);

                    return (
                      <div key={item.id} className="relative space-y-2 mb-3 group">
                        {/* Event node circle */}
                        <div
                          className={cn(
                            'absolute -left-[4px] top-1 w-3 h-3 rounded-full border shadow-xs z-20',
                            config.iconClass.replace('bg-', 'border-').replace('/30', '/50')
                          )}
                        >
                          <div className="w-1.5 h-1.5 rounded-full bg-white absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                          <Icon className="h-2.5 w-2.5 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                        </div>

                        {/* Event Content */}
                        <div className="space-y-1">
                          {/* Line 1: Action badge + Username + Timestamp */}
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className={cn('text-[10px] font-semibold border', config.badgeClass)}>
                                {config.label}
                              </Badge>

                              {item.fromState && item.toState && (
                                <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                  <span className="font-medium text-foreground">{item.fromState}</span>
                                  <ArrowRight className="h-2.5 w-2.5 opacity-60" />
                                  <span className="font-bold text-foreground">{item.toState}</span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground flex-wrap">
                              <span title={new Date(item.createdAt).toLocaleString()}>
                                {formattedTime || formatDate(item.createdAt)}
                              </span>
                              <span>&bull;</span>
                              <span>{timeAgo(item.createdAt)}</span>
                            </div>
                          </div>

                          {/* Line 2: Officer name */}
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="font-semibold text-foreground truncate">{item.actorName}</span>
                            {item.actorRole && (
                              <Badge variant="secondary" className="text-[10px] py-0 px-1 font-normal shrink-0">
                                {item.actorRole}
                              </Badge>
                            )}
                            <span className="text-[10px] text-muted-foreground opacity-70">
                              ✓ Completed
                            </span>
                          </div>

                          {/* Line 3: Italic justification */}
                          {item.justification && (
                            <p className="text-[11px] italic text-muted-foreground pl-1 leading-tight">
                              &ldquo;{item.justification}&rdquo;
                            </p>
                          )}

                          {/* Line 4: Attachment view/download icons */}
                          {!isDossierSealed && (Boolean(item.attachments?.length) || Boolean(supportingFileId)) && (
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
                                Docs:
                              </span>
                              {(item.attachments && item.attachments.length > 0
                                ? item.attachments
                                : supportingFileId
                                ? [{ id: String(supportingFileId), original_name: item.attachment?.original_name || 'Document' }]
                                : []
                              ).map((att, attIdx) => (
                                <div
                                  key={attIdx}
                                  className="inline-flex items-center gap-1"
                                >
                                  <a
                                    href={`/api/files/${att.id}/download?preview=true`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1 text-muted-foreground hover:text-primary transition-colors"
                                    title="Preview"
                                    aria-label="Preview"
                                  >
                                    <Eye className="h-3 w-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onDownloadFile) {
                                        onDownloadFile(String(att.id));
                                      } else {
                                        window.open(`/api/files/${att.id}/download`, '_blank');
                                      }
                                    }}
                                    className="p-1 text-muted-foreground hover:text-primary transition-colors"
                                    title="Download"
                                    aria-label="Download"
                                  >
                                    <Download className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  });
                })
              ) : (
                <div className="text-center py-8 text-muted-foreground text-xs">
                  <History className="h-6 w-6 mx-auto opacity-40 mb-1" />
                  <p>No workflow events yet.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default VerticalPhaseTimeline;
