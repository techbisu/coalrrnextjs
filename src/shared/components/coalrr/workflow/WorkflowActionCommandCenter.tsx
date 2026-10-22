'use client'

import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Textarea } from '@/shared/components/ui/textarea'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import {
  AlertCircle,
  Building2,
  FileText,
  Upload,
  Send,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Lightbulb,
  Plus,
  Trash2,
} from 'lucide-react'
import { AreaSelect, MineSelect, UserSelect } from '@/shared/components/coalrr/selects'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { toast } from 'sonner'
import { useQuery, useQueryClient } from '@tanstack/react-query'

export interface EnhancedTransitionPayload {
  name: string
  label?: string
  fromState?: string
  toState?: string
  to?: string
  role?: string
  routingType?: string
  guards?: {
    canExecute: boolean
    blockingReasons?: Array<{ code: string; label: string; targetType?: string; targetCode?: string }>
  }
  destination?: {
    state: string
    label?: string
    targetRole?: string
  }
  recipient?: {
    required: boolean
    selectionType?: 'AREA' | 'MINE' | 'CASCADE_AREA_MINE_UNIT' | 'USER' | null
    allowedAreaCds?: string[]
    allowedMineCds?: string[]
  }
  reason?: {
    required: boolean
  }
  supportingDocument?: {
    allowed: boolean
    required: boolean
  }
  recommendations?: {
    allowed?: boolean
    applicableItems?: Array<{ targetType: string; targetCode: string; label: string; isMandatory?: boolean }>
  }
}

export interface WorkflowActionCommandCenterProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  moduleCode?: string
  entityType?: string
  transition: EnhancedTransitionPayload | null
  onCompleted?: () => void
  suggestedRecipient?: { role?: string; reason?: string; count: number } | null
  fromUser?: { id: number; name: string; role?: string; taskCount: number; completedCount: number } | null
  waitingTasks?: Array<{ id: string; label: string; requiredRole?: string; classification: string }>
}

export function WorkflowActionCommandCenter({
  open,
  onOpenChange,
  proposalId,
  moduleCode,
  entityType,
  transition,
  onCompleted,
  suggestedRecipient,
  fromUser,
  waitingTasks,
}: WorkflowActionCommandCenterProps) {
  const suggestedRole = suggestedRecipient?.role
  const queryClient = useQueryClient()
  const [areaCd, setAreaCd] = React.useState<string | undefined>()
  const [targetMines, setTargetMines] = React.useState<string[]>([])
  const [targetRole, setTargetRole] = React.useState<string | undefined>()
  const [targetUserId, setTargetUserId] = React.useState<string | undefined>()
  const [comments, setComments] = React.useState('')
  const [file, setFile] = React.useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [recommendations, setRecommendations] = React.useState<
    Array<{
      targetType: 'MILESTONE' | 'CHECKLIST' | 'DOCUMENT_SIGNATURE' | 'WORKFLOW_ACTION'
      targetCode: string
      mode: 'RECOMMENDED' | 'REQUIRED'
      reason?: string
    }>
  >([])

  // Reset local state whenever dialog opens, pre-select role from transition destination
  React.useEffect(() => {
    if (open) {
      setAreaCd(undefined)
      setTargetMines([])
      setTargetRole(suggestedRole || transition?.destination?.targetRole || undefined)
      setTargetUserId(undefined)
      setComments('')
      setFile(null)
      setError(null)
      setIsSubmitting(false)
      setRecommendations([])
    }
  }, [open, transition])

  if (!transition) return null

  const isReturn = transition.reason?.required ?? (transition.name.toLowerCase().includes('return') || transition.name.toLowerCase().includes('reject'))
  const isIntraStage = transition.name === 'forward_for_signature' || transition.name.includes('handover')
  const isRecipientRequired = Boolean(transition.recipient?.required || transition.recipient?.selectionType || isIntraStage)

  // Fetch live section status to enforce gate invariants for forward transitions
  const { data: sectionData } = useQuery<{ data: any }>({
    queryKey: ['proposal-section-status', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${proposalId}/sections`)
      if (!res.ok) throw new Error('Failed to fetch sections')
      return res.json()
    },
    enabled: open && !isReturn && !!proposalId,
    staleTime: 10 * 1000,
  })

  const gate = sectionData?.data?.gate
  const sectionBlockingReasons: Array<{ code: string; label: string; targetType?: string; targetCode?: string }> =
    !isReturn && gate && !gate.canForward
      ? gate.incompleteSectionNames.map((name: string) => ({
          code: 'INCOMPLETE_SECTION',
          label: `Mandatory section incomplete: ${name}`,
        }))
      : []

  const transitionBlockingReasons = (transition.guards?.blockingReasons || []) as Array<{
    code: string
    label: string
    targetType?: string
    targetCode?: string
  }>
  const combinedBlockingReasons = [...transitionBlockingReasons, ...sectionBlockingReasons]
  const blockingReasons = combinedBlockingReasons.filter(
    (item, index, self) => index === self.findIndex((b) => b.label === item.label)
  )

  const canExecute = (transition.guards?.canExecute ?? true) && sectionBlockingReasons.length === 0

  // Cascading reset handlers for strict state hygiene
  const handleAreaChange = (val: string | string[]) => {
    const selectedArea = typeof val === 'string' ? val : (Array.isArray(val) ? val[0] : undefined)
    setAreaCd(selectedArea)
    setTargetMines([])
    setTargetUserId(undefined)
  }

  const handleMineChange = (val: string | string[]) => {
    const selectedMines = Array.isArray(val) ? val : (val ? [val] : [])
    setTargetMines(selectedMines)
    setTargetUserId(undefined)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!canExecute) {
      setError('Cannot execute transition while compliance guards are blocked.')
      return
    }

    if (isReturn && !comments.trim()) {
      setError('Justification note is required when returning a proposal.')
      return
    }

    if (transition.recipient?.required) {
      if (transition.recipient?.selectionType === 'USER' && !targetUserId) {
        setError('Please select a target official / user before submitting.')
        return
      } else if (transition.recipient?.selectionType !== 'USER' && !areaCd && targetMines.length === 0 && !targetUserId) {
        setError('Please select a target destination (Area / Mine Office or Assigned User) before submitting.')
        return
      }
    }

    if (transition.supportingDocument?.required && !file) {
      setError('Supporting document attachment is mandatory for this transition.')
      return
    }

    try {
      setIsSubmitting(true)
      setError(null)

      const transitionEndpoint = moduleCode
        ? '/api/workflow/transition'
        : `/api/proposals/${proposalId}/transition`

      // Section 4.3 contract: mode + assignees (system routes by default).
      // Intra-phase signature circulation may pin a user via the legacy field
      // (the API keeps that narrow exception); macro transitions let AUTO
      // route unless the officer explicitly picked someone from the
      // pre-populated computed list.
      const pickedUser = targetUserId ? Number(targetUserId) : undefined;
      const payload = moduleCode
        ? {
            moduleCode,
            entityType: entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entityId: proposalId,
            transition: transition.name,
            role: transition.role || undefined,
            comments,
            mode: (transition.recipient?.required && pickedUser ? 'suggest' : 'auto') as 'auto' | 'suggest',
            assignees: pickedUser ? [pickedUser] : undefined,
            area_cd: areaCd,
            target_mines: targetMines.length > 0 ? targetMines : undefined,
            target_role: targetRole,
            recommendations: recommendations.length > 0 ? recommendations : undefined,
          }
        : {
            transition: transition.name,
            role: transition.role || undefined,
            comments,
            area_cd: areaCd,
            target_mines: targetMines.length > 0 ? targetMines : undefined,
            target_user_id: targetUserId,
            target_role: targetRole,
            recommendations: recommendations.length > 0 ? recommendations : undefined,
          }

      const res = await fetch(transitionEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || data.message || 'Workflow transition failed')
      }

      toast.success(data.message || `State transitioned to ${data.toState || data.newState || 'next stage'}`)
      queryClient.invalidateQueries({ queryKey: ['proposals', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['checklist'] })

      onOpenChange(false)
      onCompleted?.()
    } catch (err: any) {
      setError(err.message || 'Failed to submit workflow action')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(val) => !isSubmitting && onOpenChange(val)}>
      <DialogContent className="max-w-lg sm:max-w-xl max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Badge variant={isReturn ? 'destructive' : 'default'} className="text-xs px-2.5 py-0.5">
                {isReturn ? 'Return Back Action' : 'Forward / Advance Action'}
              </Badge>
              {transition.routingType && (
                <Badge variant="outline" className="text-xs text-muted-foreground uppercase font-mono">
                  {transition.routingType}
                </Badge>
              )}
            </div>
            <DialogTitle className="text-lg font-semibold flex items-center gap-2 mt-1">
              <ArrowLeftRight className="h-5 w-5 text-primary" />
              {transition.label || transition.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {fromUser ? fromUser.name + ' (' + (fromUser.role?.replace(/_/g, ' ') || 'User') + ') is forwarding from' : 'Transitioning proposal from'}{' '}
              <span className="font-semibold text-foreground">{transition.fromState || 'Current State'}</span> to{' '}
              <span className="font-semibold text-foreground">{transition.destination?.state || transition.toState || transition.to}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Blocking Reasons Alert Banner */}
            {!canExecute && blockingReasons.length > 0 && (
              <div className="rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground800 dark:bg-destructive-soft/40 dark:text-destructive-soft-foreground200 border border-destructive dark:border-destructive space-y-1">
                <div className="flex items-center gap-2 font-semibold text-destructive-soft-foreground900 dark:text-destructive-soft-foreground100">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-destructive" />
                  <span>Workflow Transition Blocked by Prerequisites</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-xs ">
                  {blockingReasons.map((b, i) => (
                    <li key={i}>{b.label}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="flex items-center gap-2 rounded-md bg-warning-soft p-3 text-xs text-warning dark:bg-warning-soft/40 dark:text-warning-soft-foreground border border-warning dark:border-warning">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* From → To User Banner */}
            {fromUser && (
              <div className="rounded-lg bg-info-soft border border-info dark:bg-info-soft/30 dark:border-info p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-info dark:text-info">
                  <Send className="h-3.5 w-3.5 text-info" />
                  <span>Forwarding from you</span>
                </div>
                <div className="flex items-center gap-2 text-xs ">
                  <div className="flex items-center gap-1.5 bg-white dark:bg-muted rounded-md px-2.5 py-1.5 border border-info dark:border-info">
                    <span className="font-semibold text-foreground">{fromUser.name}</span>
                    <span className="text-muted-foreground">({fromUser.role?.replace(/_/g, ' ') || 'User'})</span>
                    <Badge variant="secondary" className="text-xs ml-1">{fromUser.completedCount} done</Badge>
                  </div>
                  <ArrowLeftRight className="h-3.5 w-3.5 text-info shrink-0" />
                  <div className="flex items-center gap-1.5 bg-success-soft dark:bg-success-soft/30 rounded-md px-2.5 py-1.5 border border-success dark:border-success">
                    {suggestedRecipient ? (
                      <>
                        <span className="font-semibold text-success-soft-foreground dark:text-success-soft-foreground">{suggestedRecipient.role?.replace(/_/g, ' ') || 'Next User'}</span>
                        <Badge variant="outline" className="text-xs text-success border-success">{suggestedRecipient.count} task{suggestedRecipient.count !== 1 ? 's' : ''}</Badge>
                      </>
                    ) : (
                      <span className="text-muted-foreground italic">Select recipient below</span>
                    )}
                  </div>
                </div>
                {suggestedRecipient?.reason && (
                  <p className="text-xs text-info-soft-foreground dark:text-info-soft-foreground italic">
                    Suggested: {suggestedRecipient.reason}
                  </p>
                )}
              </div>
            )}

            {/* Scope-Aware Cascading Destination Selector */}
            {isRecipientRequired && (
              <div className="space-y-3 p-3 rounded-lg bg-muted border border-border dark:bg-muted dark:border-border">
                <Label className="text-xs font-semibold text-foreground dark:text-foreground flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-primary" />
                  Target Recipient Destination <span className="text-destructive">*</span>
                </Label>

                {isIntraStage ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs text-muted-foreground block mb-1">Target Official Role</Label>
                      <select
                        value={targetRole || ''}
                        onChange={(e) => {
                          setTargetRole(e.target.value || undefined)
                          setTargetUserId(undefined)
                        }}
                        className="w-full h-9 rounded-md border border-input bg-card px-3 py-1 text-xs shadow-2xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <option value="">{suggestedRole ? "Pre-selected: " + suggestedRole.replace(/_/g, " ") : "Select Target Role..."}</option>
                        {(waitingTasks || []).filter(w => w.classification === "WAITING_ON_ASSIGNEE").map((w) => (
                          <option key={w.id} value={w.requiredRole || ""}>
                            {(w.requiredRole || "").replace(/_/g, " ")} — {w.label}
                          </option>
                        ))}
                        {(!waitingTasks || waitingTasks.length === 0) && (
                          <option value="">No role-based tasks waiting in this stage</option>
                        )}
                      </select>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground block mb-1">Assigned Official / User</Label>
                      <UserSelect
                        roleFilter={targetRole}
                        ignoreScope={true}
                        value={targetUserId}
                        onChange={(val) => setTargetUserId(typeof val === 'string' ? val : (Array.isArray(val) ? val[0] : undefined))}
                        placeholder="Select Target Official / User..."
                        className="bg-card text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    {transition.recipient?.selectionType === 'USER' ? (
                      /* MACRO-PHASE FORWARDING: Show user picker only (skip area/mine selects) */
                      <div>
                        <Label className="text-xs text-muted-foreground block mb-1">Assign To (Next Stage)</Label>
                        <UserSelect
                          ignoreScope={true}
                          value={targetUserId}
                          onChange={(val) => setTargetUserId(typeof val === 'string' ? val : (Array.isArray(val) ? val[0] : undefined))}
                          placeholder="Select the official who should handle the next stage..."
                          className="bg-card text-xs"
                        />
                      </div>
                    ) : (
                      /* CROSS-COLLIERY / AREA ROUTING: Show area/mine selects */
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <Label className="text-xs text-muted-foreground block mb-1">Area Office</Label>
                            <AreaSelect
                              value={areaCd}
                              onChange={handleAreaChange}
                              placeholder="Select Target Area..."
                              className="bg-card text-xs"
                            />
                          </div>

                          <div>
                            <Label className="text-xs text-muted-foreground block mb-1">Mine / Colliery Office</Label>
                            <MineSelect
                              areaCd={areaCd}
                              value={targetMines.length === 1 ? targetMines[0] : targetMines}
                              onChange={handleMineChange}
                              disabled={!areaCd}
                              placeholder={transition.routingType === 'MULTI_TARGET' ? "Select Target Mines..." : "Select Target Mine..."}
                              className="bg-card text-xs"
                              isMulti={transition.routingType === 'MULTI_TARGET'}
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Justification & Review Remarks */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium flex items-center gap-1">
                Justification / Review Remarks {isReturn && <span className="text-destructive">*</span>}
              </Label>
              <Textarea
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder={
                  isReturn
                    ? 'State the specific discrepancies, missing items, or required revisions...'
                    : 'Add optional review remarks or approval notes...'
                }
                className="min-h-[90px] text-xs resize-y"
              />
            </div>

            {/* Optional / Mandatory Supporting Document Attachment */}
            {transition.supportingDocument?.allowed !== false && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium flex items-center gap-1">
                  <Upload className="h-3.5 w-3.5 text-muted-foreground" />
                  Supporting Document {transition.supportingDocument?.required ? <span className="text-destructive">*</span> : '(Optional)'}
                </Label>
                <div className="relative rounded-md border border-dashed border-border bg-muted/20 p-3 text-center transition-colors hover:bg-muted/40">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  {file ? (
                    <div className="flex items-center justify-between text-xs text-foreground">
                      <span className="flex items-center gap-2 truncate font-medium">
                        <FileText className="h-4 w-4 text-primary" />
                        {file.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({(file.size / 1024 / 1024).toFixed(2)} MB)
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                      <Upload className="h-4 w-4 text-muted-foreground" />
                      <span>Click or drag file to attach (PDF, DOCX, Verification Copies)</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant={isReturn ? 'destructive' : 'default'}
              disabled={isSubmitting || !canExecute}
              className={`gap-1.5 text-xs font-medium ${
                isReturn ? 'bg-brand hover:bg-brand/90' : 'bg-brand hover:bg-brand/90'
              } text-white`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  {isReturn ? <ArrowLeftRight className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Confirm &amp; Execute
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
