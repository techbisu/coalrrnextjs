'use client'

import * as React from 'react'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MessageSquare,
  HelpCircle,
  Eye,
  Send,
  Loader2,
  FileText,
  Clock,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  Paperclip,
} from 'lucide-react'
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { timeAgo } from '@/lib/utils/formatters'
import { toast } from 'sonner'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { WorkflowTaskItemDto } from '@/domain/repositories/IWorkflowTaskRepository'

export interface ReviewAdvisoryTaskCardProps {
  task: WorkflowTaskItemDto
  onTaskResponded?: () => void
  onNavigateProposal?: (id: string) => void
}

export function ReviewAdvisoryTaskCard({
  task,
  onTaskResponded,
  onNavigateProposal,
}: ReviewAdvisoryTaskCardProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [isRespondOpen, setIsRespondOpen] = useState(false)
  const [responseComment, setResponseComment] = useState('')
  const [supportingFileId, setSupportingFileId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const meta = (task.metadata_json as any) || {}
  const requesterName = meta.requester_name || meta.created_by_name || 'Workflow Requester'
  const justification = meta.justification || meta.description || task.task_label || 'Advisory review requested.'
  const recommendation = meta.recommendation || null
  const attachments = Array.isArray(meta.attachments) ? meta.attachments : []

  const isPending = task.status === 'PENDING'
  const entityType = task.process_instance?.entity_type || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
  const entityId = task.process_instance?.entity_id || task.proposal?.proposal_id || ''
  const proposalId = entityId

  // Submit Review Response Mutation
  const respondMutation = useMutation({
    mutationFn: async () => {
      const commentTrimmed = responseComment.trim()
      if (commentTrimmed.length < 20) {
        throw new Error(t('comment_min_length', 'Review comments must be at least 20 characters long.'))
      }

      const payload = {
        processInstanceId: task.process_instance_id,
        entityType,
        entityId,
        action: 'REVIEW_RESPONSE',
        mode: 'AUTO',
        justification: commentTrimmed,
        supportingFileId: supportingFileId || undefined,
      }

      const res = await fetch('/api/workflow/routing-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit review response')
      }
      return data
    },
    onSuccess: () => {
      toast.success(t('review_response_submitted', 'Review comments submitted successfully'))
      queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
      setIsRespondOpen(false)
      onTaskResponded?.()
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Failed to submit response')
    },
  })

  const handleSubmitResponse = () => {
    setErrorMsg(null)
    respondMutation.mutate()
  }

  return (
    <>
      <div className="flex flex-col gap-3 p-4 rounded-xl border border-blue-500/30 bg-blue-50/15 dark:bg-blue-950/10 transition-colors hover:bg-blue-50/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300">
              <Eye className="h-4 w-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-foreground">
                {task.task_label || t('review_advisory_title', 'Advisory Review Request')}
              </span>
              <p className="text-[11px] text-muted-foreground">
                {t('requested_by', 'Requested by')} <strong className="text-foreground">{requesterName}</strong> · {timeAgo(task.entry_ts)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30 font-semibold uppercase">
              {t('advisory_only', 'REVIEW-ADVISORY (Non-blocking)')}
            </Badge>
            {isPending ? (
              <Button
                size="sm"
                onClick={() => setIsRespondOpen(true)}
                className="h-7 text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1.5 shadow-xs"
              >
                <MessageSquare className="h-3 w-3" />
                {t('action_respond', 'Respond')}
              </Button>
            ) : (
              <Badge variant="outline" className="text-[10px] text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30 gap-1">
                <CheckCircle2 className="h-3 w-3" />
                {t('responded', 'Responded')}
              </Badge>
            )}
          </div>
        </div>

        {/* Justification Text */}
        <div className="text-xs text-foreground bg-background/60 p-2.5 rounded-lg border border-border/60">
          <span className="font-semibold text-muted-foreground block text-[10px] uppercase tracking-wider mb-1">
            {t('requester_justification', 'Requester Justification')}:
          </span>
          <p className="whitespace-pre-wrap">{justification}</p>
        </div>

        {/* Highlighted Recommendation Block (accent border) */}
        {recommendation && (
          <div className="text-xs p-2.5 rounded-lg border-l-4 border-l-blue-600 bg-blue-500/10 border border-blue-500/20 text-foreground">
            <span className="font-bold text-blue-800 dark:text-blue-300 block text-[10px] uppercase tracking-wider mb-0.5">
              {t('requester_recommendation', 'Requester Recommendation')}:
            </span>
            <p className="whitespace-pre-wrap font-medium">{recommendation}</p>
          </div>
        )}

        {/* Attachments Chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Paperclip className="h-3 w-3" />
              {t('attachments', 'Attachments')}:
            </span>
            {attachments.map((att: any, idx: number) => (
              <a
                key={idx}
                href={`/api/files/${att.file_id || att.id}/download`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted hover:bg-muted/80 text-[11px] font-medium text-foreground border transition-colors"
              >
                <FileText className="h-3 w-3" />
                <span className="truncate max-w-[140px]">{att.name || att.original_name || 'Document'}</span>
              </a>
            ))}
          </div>
        )}

        {/* Deep Navigation Link to Proposal */}
        {proposalId && onNavigateProposal && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => onNavigateProposal(proposalId)}
              className="text-[11px] text-primary hover:underline flex items-center gap-1 font-semibold"
            >
              <span>{t('view_proposal_workspace', 'View Proposal Workspace')}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Respond Dialog */}
      <Dialog open={isRespondOpen} onOpenChange={setIsRespondOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold text-blue-800 dark:text-blue-300">
              <MessageSquare className="h-4 w-4" />
              {t('respond_to_review_title', 'Provide Advisory Review Comments')}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('respond_desc', 'Your comments will be logged into the audit chain and clear this review request.')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="review-response-comment" className="text-xs font-bold">
                  {t('review_comments_label', 'Review Comments & Advice')} *
                </Label>
                <span className="text-[11px] text-muted-foreground font-mono">
                  {responseComment.trim().length} / 20 {t('chars_min', 'min chars')}
                </span>
              </div>
              <Textarea
                id="review-response-comment"
                rows={4}
                value={responseComment}
                onChange={(e) => setResponseComment(e.target.value)}
                placeholder={t(
                  'response_placeholder',
                  'Document your findings, recommendations, or clearance advice for the initiator (minimum 20 characters)...'
                )}
                className="text-xs"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-destructive font-semibold">{errorMsg}</p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRespondOpen(false)}
              disabled={respondMutation.isPending}
            >
              {t('cancel', 'Cancel')}
            </Button>
            <Button
              size="sm"
              onClick={handleSubmitResponse}
              disabled={responseComment.trim().length < 20 || respondMutation.isPending}
              className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5 text-xs shadow-xs"
            >
              {respondMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('submitting', 'Submitting...')}</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('submit_response', 'Submit Review Advice')}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
