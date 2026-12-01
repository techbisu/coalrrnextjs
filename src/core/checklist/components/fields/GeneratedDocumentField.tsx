'use client'

import React from 'react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  FileText,
  CheckCircle2,
  Download,
  ExternalLink,
  Sparkles,
  Clock,
  Lock,
  PenTool,
  Check,
} from 'lucide-react'

interface GeneratedDocumentFieldProps {
  ruleId: string;
  title: string;
  description?: string;
  isMandatory?: boolean;
  inputSchema?: any;
  generatedDocInfo?: {
    instanceId?: string;
    templateCode: string;
    status: 'PENDING' | 'DRAFT' | 'INCOMPLETE' | 'COMPLETED' | 'QUEUED' | 'GENERATING' | 'FAILED' | string;
    generatedDocId?: string;
    stepDetails?: Array<{
      type: 'GENERATE' | 'ADDITIONAL_INFO' | 'REVIEW' | 'SIGN';
      status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'LOCKED';
      permission?: string;
      label: string;
    }>;
    nextAction?: {
      type: 'GENERATE' | 'ADDITIONAL_INFO' | 'REVIEW' | 'SIGN';
      permission?: string;
      label: string;
      canCurrentUserAct?: boolean;
    };
    /** Current-stage signature progress from DocumentSignatureRequirementResolver */
    signatureRequirement?: {
      completed: number;
      total: number;
      allCurrentStageSatisfied: boolean;
      nextPendingPermission?: string;
      downstreamCount?: number;
      segmentedRules?: {
        currentStagePending?: any[];
        downstreamPending?: any[];
        applied?: any[];
        myPendingSignatures?: any[];
        otherPendingSignatures?: any[];
      };
    };
    isSignedByCurrentUser?: boolean;
  };
  /** Authoritative satisfaction flag from checklist DTO — use this, not docStatus */
  isSatisfied?: boolean;
  submission?: {
    status: string;
    documentId?: string;
    userInput?: any;
    updtTs?: string;
  } | null;
  onOpenWorkspace: (templateCode: string) => void;
  onSubmitRequirement?: (requirementId: string, documentId?: string, userInput?: any) => Promise<void>;
  checkableType?: string;
  checkableId?: string;
  moduleCode?: string;
  readonly?: boolean;
}

export function GeneratedDocumentField({
  ruleId,
  title,
  description,
  isMandatory,
  inputSchema,
  generatedDocInfo,
  submission,
  onOpenWorkspace,
  onSubmitRequirement,
  checkableType,
  checkableId,
  moduleCode,
  readonly = false,
  isSatisfied: isSatisfiedProp,
}: GeneratedDocumentFieldProps) {
  const t = useAppTranslation('common');
  const templateCode = generatedDocInfo?.templateCode || inputSchema?.template_code || inputSchema?.templateCode || 'UNKNOWN';
  const docStatus = generatedDocInfo?.status || 'PENDING';
  
  const isGenerating = docStatus === 'QUEUED' || docStatus === 'GENERATING';
  const isFailed = docStatus === 'FAILED';
  // Use the authoritative isSatisfied prop when provided; fall back to local derivation for backward compat
  const isSatisfied = isSatisfiedProp !== undefined
    ? isSatisfiedProp
    : docStatus === 'COMPLETED' || submission?.status === 'SUBMITTED' || submission?.status === 'AUTO_SATISFIED' || submission?.status === 'APPROVED';
  const isDraft = docStatus === 'DRAFT' || docStatus === 'INCOMPLETE';

  const hasGeneratedDoc = Boolean(
    generatedDocInfo?.generatedDocId ||
    submission?.documentId ||
    docStatus === 'COMPLETED' ||
    docStatus === 'DRAFT' ||
    docStatus === 'INCOMPLETE'
  );

  const nextAction = generatedDocInfo?.nextAction;
  const stepDetails = generatedDocInfo?.stepDetails || [];
  const sigReq = generatedDocInfo?.signatureRequirement;
  const signatureProgress = sigReq && sigReq.total > 0
    ? Math.min(100, Math.max(0, Math.round((sigReq.completed / sigReq.total) * 100)))
    : 0;
  const workspaceActionLabel = !hasGeneratedDoc && !isFailed && !isGenerating
    ? t('checklist_ui.start', 'Start')
    : hasGeneratedDoc &&
      !isFailed &&
      !isGenerating &&
      nextAction?.canCurrentUserAct === true &&
      nextAction.type !== 'GENERATE'
    ? t('checklist_ui.continue_action', { action: nextAction.label })
    : t('checklist_ui.open_workspace', 'Open Workspace');

  return (
    <div className={`p-4 rounded-xl border transition-all duration-200 ${
      isSatisfied
        ? 'bg-info-soft/40 border-info/80 dark:bg-info-soft/40 dark:border-info/40'
        : isGenerating || isDraft
        ? 'bg-warning-soft/40 border-warning/80 dark:bg-warning-soft/10 dark:border-warning/40'
        : isFailed
        ? 'bg-destructive-soft/40 border-destructive/80 dark:bg-destructive-soft/40 dark:border-destructive/40'
        : 'bg-card border-border shadow-sm hover:border-info/50'
    }`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-foreground">{title}</span>
            <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground dark:border-info text-xs py-0 h-4">
              <Sparkles className="w-2.5 h-2.5 mr-1" />
              {t('checklist_ui.docx_engine_form', 'Docx Engine Form')}
            </Badge>
            <Badge variant="secondary" className="font-mono text-xs bg-muted/60">
              {templateCode}
            </Badge>
            {isMandatory && (
              <Badge variant="destructive" className="text-xs py-0 h-4 uppercase tracking-wider">
                {t('checklist_ui.required', 'Required')}
              </Badge>
            )}
          </div>

          {/* Granular Step Progress Badges */}
          {stepDetails.length > 0 && (
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              {stepDetails.map((st, idx) => (
                <Badge
                  key={idx}
                  variant="outline"
                  className={`text-xs px-1.5 py-0 font-normal h-4 gap-1 ${
                    st.status === 'COMPLETED'
                      ? 'bg-success-soft text-success-soft-foreground border-success'
                      : st.status === 'PENDING'
                      ? 'bg-warning-soft text-warning-soft-foreground border-warning'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {st.status === 'COMPLETED' ? <Check className="h-2.5 w-2.5" aria-hidden /> : st.status === 'LOCKED' ? <Lock className="h-2.5 w-2.5" aria-hidden /> : <Clock className="h-2.5 w-2.5" aria-hidden />} {t(`checklist_ui.step_${st.type.toLowerCase()}`, st.type)}
                </Badge>
              ))}
            </div>
          )}

          {/* Signature progress indicator — generic, driven by DocumentSignatureRequirementResolver */}
          {sigReq && sigReq.total > 0 && (
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <PenTool className="w-2.5 h-2.5" />
                  {t('checklist_ui.current_stage_signatures', 'Current-stage signatures')}
                </span>
                <span className={`font-semibold ${
                  sigReq.allCurrentStageSatisfied
                    ? 'text-success-soft-foreground dark:text-success-soft-foreground'
                    : 'text-warning-soft-foreground dark:text-warning-soft-foreground'
                }`}>
                  {sigReq.completed} / {sigReq.total}
                </span>
              </div>
              <Progress
                value={signatureProgress}
                aria-label={t('checklist_ui.current_stage_signatures', 'Current-stage signatures')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={signatureProgress}
                aria-valuetext={t('checklist_ui.signature_progress', {
                  completed: sigReq.completed,
                  total: sigReq.total,
                })}
                className="h-1 bg-muted"
                indicatorClassName={`transition-all duration-500 ${
                  sigReq.allCurrentStageSatisfied ? 'bg-success' : 'bg-warning'
                }`}
                />
              {!sigReq.allCurrentStageSatisfied && sigReq.nextPendingPermission && (
                <p className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground italic">
                  {t('checklist_ui.awaiting_permission', {
                    permission: sigReq.nextPendingPermission,
                  })}
                </p>
              )}
              {/* Role-wise segmented signature badges */}
              <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                {sigReq.segmentedRules?.myPendingSignatures && sigReq.segmentedRules.myPendingSignatures.length > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-medium h-4 bg-primary/10 text-primary border-primary">
                    {t('checklist_ui.actionable_by_you', {
                      count: sigReq.segmentedRules.myPendingSignatures.length,
                    })}
                  </Badge>
                )}
                {sigReq.segmentedRules?.otherPendingSignatures && sigReq.segmentedRules.otherPendingSignatures.length > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-normal h-4 bg-warning-soft text-warning-soft-foreground border-warning">
                    {t('checklist_ui.pending_other_roles', {
                      count: sigReq.segmentedRules.otherPendingSignatures.length,
                    })}
                  </Badge>
                )}
                {typeof sigReq.downstreamCount === 'number' && sigReq.downstreamCount > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-normal h-4 bg-muted text-muted-foreground border-border">
                    {t('checklist_ui.downstream_slots', {
                      count: sigReq.downstreamCount,
                    })}
                  </Badge>
                )}
              </div>
            </div>
          )}

          {description && <p className="text-xs text-muted-foreground leading-relaxed mt-1">{description}</p>}
        </div>

        <div>
          {isSatisfied ? (
            <Badge className="bg-success-solid text-success-foreground gap-1 shrink-0 text-xs">
              <CheckCircle2 className="w-3.5 h-3.5" /> {t('checklist_ui.finalized_complete', 'Finalized & Complete')}
            </Badge>
          ) : isGenerating ? (
            <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground border-warning gap-1 text-xs animate-pulse">
              <Clock className="w-3.5 h-3.5 animate-spin text-warning" /> {t('checklist_ui.generating', 'Generating...')}
            </Badge>
          ) : isFailed ? (
            <Badge variant="destructive" className="gap-1 text-xs">
              {t('checklist_ui.generation_failed', 'Generation Failed')}
            </Badge>
          ) : isDraft ? (
            generatedDocInfo?.isSignedByCurrentUser ? (
              <Badge className="bg-brand text-white gap-1 text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('checklist_ui.signed_by_you_in_progress', 'Signed by You (In Progress)')}
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground gap-1 text-xs">
                <Clock className="w-3.5 h-3.5" /> {t('checklist_ui.in_progress', 'In Progress')}
              </Badge>
            )
          ) : (
            <Badge variant="outline" className="text-muted-foreground text-xs">
              {t('checklist_ui.not_started', 'Not Started')}
            </Badge>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-border/60 mt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-info-soft-foreground dark:text-info-soft-foreground" />
          <span>
            {isSatisfied
              ? t('checklist_ui.document_compiled_reviewed_signed', 'Document compiled, reviewed & signed')
              : nextAction && nextAction.canCurrentUserAct === true
              ? t('checklist_ui.next_action_required', { action: nextAction.label })
              : nextAction
              ? t('checklist_ui.awaiting_action', {
                  action: nextAction.label,
                  permission: nextAction.permission?.split('.').pop()?.replace(/[-_]/g, ' ') || t('checklist_ui.next_signatory', 'Next Signatory'),
                })
              : t('checklist_ui.auto_populates_template', 'Auto-populates domain fields into official .docx template')}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          {(generatedDocInfo?.generatedDocId || submission?.documentId) && (
            <Button variant="outline" size="sm" asChild className="h-8 w-full sm:w-auto text-xs bg-background">
              <a href={`/api/files/${generatedDocInfo?.generatedDocId || submission?.documentId}/download`} target="_blank" rel="noreferrer">
                <Download className="mr-1.5 h-3.5 w-3.5" />
                {t('checklist_ui.view_file', 'View File')}
              </a>
            </Button>
          )}

          {readonly ? (
            <div className="flex items-center text-xs text-muted-foreground bg-muted px-2.5 py-1.5 rounded-md font-medium border border-border">
              <Lock className="w-3 h-3 mr-1.5" />
              {t('checklist_ui.locked', 'Locked')}
            </div>
          ) : (
            <>
              {!isSatisfied && (
              <Button
                size="sm"
                onClick={() => onOpenWorkspace(templateCode)}
                className="h-8 w-full sm:w-auto text-xs"
              >
                {!hasGeneratedDoc && !isGenerating && !isFailed
                  ? <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  : <ExternalLink className="mr-1.5 h-3.5 w-3.5" />}
                {workspaceActionLabel}
              </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
