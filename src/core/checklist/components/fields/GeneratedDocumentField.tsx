'use client'

import React, { useState } from 'react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import {
  FileText,
  CheckCircle2,
  Download,
  ExternalLink,
  Sparkles,
  Clock,
  Lock,
  PenTool,
  Edit3,
  ShieldCheck,
  Check,
  UploadCloud,
  X,
} from 'lucide-react'
import { DocumentUploader } from '@/shared/components/coalrr'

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
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [isSubmittingUpload, setIsSubmittingUpload] = useState(false);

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

  const handleUploadComplete = async (docs: any) => {
    if (!onSubmitRequirement || !docs) return;
    const docList = Array.isArray(docs) ? docs : [docs];
    if (docList.length === 0) return;
    const uploadedId = docList[0]?.id || docList[0]?.file_id;
    if (!uploadedId) return;
    try {
      setIsSubmittingUpload(true);
      await onSubmitRequirement(ruleId, uploadedId, {
        signedScan: true,
        templateCode,
        uploadedAt: new Date().toISOString(),
      });
      setShowUploadModal(false);
    } catch (err) {
      console.error('[GeneratedDocumentField] Error uploading signed scan:', err);
    } finally {
      setIsSubmittingUpload(false);
    }
  };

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
              Docx Engine Form
            </Badge>
            <Badge variant="secondary" className="font-mono text-xs bg-muted/60">
              {templateCode}
            </Badge>
            {isMandatory && (
              <Badge variant="destructive" className="text-xs py-0 h-4 uppercase tracking-wider">
                Required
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
                  {st.status === 'COMPLETED' ? <Check className="h-2.5 w-2.5" aria-hidden /> : st.status === 'LOCKED' ? <Lock className="h-2.5 w-2.5" aria-hidden /> : <Clock className="h-2.5 w-2.5" aria-hidden />} {st.type}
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
                  Current-stage signatures
                </span>
                <span className={`font-semibold ${
                  sigReq.allCurrentStageSatisfied
                    ? 'text-success-soft-foreground dark:text-success-soft-foreground'
                    : 'text-warning-soft-foreground dark:text-warning-soft-foreground'
                }`}>
                  {sigReq.completed} / {sigReq.total}
                </span>
              </div>
              <div className="h-1 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    sigReq.allCurrentStageSatisfied ? 'bg-success/10' : 'bg-warning'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((sigReq.completed / sigReq.total) * 100))}%` }}
                />
              </div>
              {!sigReq.allCurrentStageSatisfied && sigReq.nextPendingPermission && (
                <p className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground italic">
                  Awaiting: {sigReq.nextPendingPermission}
                </p>
              )}
              {/* Role-wise segmented signature badges */}
              <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                {sigReq.segmentedRules?.myPendingSignatures && sigReq.segmentedRules.myPendingSignatures.length > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-medium h-4 bg-primary/10 text-primary border-primary">
                    Actionable by You ({sigReq.segmentedRules.myPendingSignatures.length})
                  </Badge>
                )}
                {sigReq.segmentedRules?.otherPendingSignatures && sigReq.segmentedRules.otherPendingSignatures.length > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-normal h-4 bg-warning-soft text-warning-soft-foreground border-warning">
                    Pending Other Roles ({sigReq.segmentedRules.otherPendingSignatures.length})
                  </Badge>
                )}
                {typeof sigReq.downstreamCount === 'number' && sigReq.downstreamCount > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 py-0 font-normal h-4 bg-muted text-muted-foreground border-border">
                    Downstream Slots ({sigReq.downstreamCount})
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
              <CheckCircle2 className="w-3.5 h-3.5" /> Finalized & Complete
            </Badge>
          ) : isGenerating ? (
            <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground border-warning gap-1 text-xs animate-pulse">
              <Clock className="w-3.5 h-3.5 animate-spin text-warning" /> Generating...
            </Badge>
          ) : isFailed ? (
            <Badge variant="destructive" className="gap-1 text-xs">
              Generation Failed
            </Badge>
          ) : isDraft ? (
            (generatedDocInfo as any)?.isSignedByCurrentUser ? (
              <Badge className="bg-brand text-white gap-1 text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" /> Signed by You (In Progress)
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground gap-1 text-xs">
                <Clock className="w-3.5 h-3.5" /> In Progress
              </Badge>
            )
          ) : (
            <Badge variant="outline" className="text-muted-foreground text-xs">
              Not Started
            </Badge>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-border/60 mt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-info-soft-foreground dark:text-info-soft-foreground" />
          <span>
            {isSatisfied
              ? 'Document compiled, reviewed & signed'
              : nextAction && nextAction.canCurrentUserAct === true
              ? `Next Action Required: ${nextAction.label}`
              : nextAction
              ? `Awaiting: ${nextAction.label} (${nextAction.permission?.split('.').pop()?.replace(/[-_]/g, ' ') || 'Next Signatory'})`
              : 'Auto-populates domain fields into official .docx template'}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          {(generatedDocInfo?.generatedDocId || submission?.documentId) && (
            <Button variant="outline" size="sm" asChild className="h-8 text-xs bg-background">
              <a href={`/api/files/${generatedDocInfo?.generatedDocId || submission?.documentId}/download`} target="_blank" rel="noreferrer">
                <Download className="mr-1.5 h-3.5 w-3.5" />
                View File
              </a>
            </Button>
          )}

          {readonly ? (
            <div className="flex items-center text-xs text-muted-foreground bg-muted px-2.5 py-1.5 rounded-md font-medium border border-border">
              <Lock className="w-3 h-3 mr-1.5" />
              Locked
            </div>
          ) : (
            <>
              {/* Option 1: Direct Generate button when not yet generated */}
              {!hasGeneratedDoc && !isSatisfied && (
                <Button
                  size="sm"
                  onClick={() => onOpenWorkspace(templateCode)}
                  className="h-8 text-xs bg-info-solid hover:bg-info-solid/90 text-white font-medium shadow-xs"
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  {`Generate ${templateCode.replace(/_/g, '-')}`}
                </Button>
              )}

              {/* Option 2: Direct Sign button when document is drafted or signatures are pending */}
              {hasGeneratedDoc && !isSatisfied && (
                <Button
                  size="sm"
                  onClick={() => onOpenWorkspace(templateCode)}
                  className="h-8 text-xs bg-brand hover:bg-brand/90 text-white font-medium shadow-xs"
                >
                  <PenTool className="mr-1.5 h-3.5 w-3.5" />
                  {`Sign ${templateCode.replace(/_/g, '-')}`}
                </Button>
              )}

              {/* Option 3: Upload Signed Scan button */}
              {!isSatisfied && onSubmitRequirement && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowUploadModal(!showUploadModal)}
                  className="h-8 text-xs bg-background hover:bg-muted/60"
                >
                  <UploadCloud className="mr-1.5 h-3.5 w-3.5" />
                  Upload Signed Copy
                </Button>
              )}

              {/* Workspace Trigger Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenWorkspace(templateCode)}
                className="h-8 text-xs bg-background"
              >
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Open Workspace
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Upload Signed Document Inline Panel */}
      {showUploadModal && !readonly && onSubmitRequirement && (
        <div className="mt-4 pt-4 border-t border-border/80 bg-muted/30 p-4 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <UploadCloud className="w-4 h-4 text-primary" />
                {`Upload Physical Signed Scan of ${templateCode.replace(/_/g, '-')}`}
              </span>
              <p className="text-[11px] text-muted-foreground">
                Upload physical document bearing wet-ink signatures / colliery seals (PDF only).
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowUploadModal(false)}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <DocumentUploader
            checklist_item_key={ruleId}
            mode="single"
            label={`Upload Signed ${templateCode.replace(/_/g, '-')}`}
            entity_type={checkableType || 'acq_land_schedule'}
            entity_id={checkableId || ''}
            module={moduleCode || 'LAND_SCHEDULE'}
            disabled={isSubmittingUpload}
            onChange={(docs: any) => {
              void handleUploadComplete(docs)
            }}
          />
        </div>
      )}
    </div>
  )
}
