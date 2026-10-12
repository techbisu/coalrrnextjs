'use client'

import * as React from 'react'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ProcessActionCenter, type AvailableTransition } from '@/shared/components/coalrr/ProcessActionCenter'
import { UnifiedWorkflowTimeline, type StageStep } from '@/shared/components/coalrr/UnifiedWorkflowTimeline'
import { ApprovalPanel } from '@/shared/components/coalrr/ApprovalPanel'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import { SectionSkeleton } from '@/shared/components/coalrr/SectionSkeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { useRole, usePermission } from '@/core/authorization/hooks'
import { Can } from '@/core/authorization/components/Can'
import { RoleGuard } from '@/core/authorization/components/RoleGuard'
import { toast } from 'sonner'
import {
  MapPin,
  ShieldCheck,
  Send,
  Lock,
  Camera,
  CheckCircle2,
  XCircle,
  FileCheck,
  Building,
  Loader2,
  FileText,
} from 'lucide-react'

import { PossessionOverviewTab } from '@/modules/possession/components/tabs/PossessionOverviewTab'
import { DispatchWizardModal } from '@/modules/possession/components/DispatchWizardModal'
import { FieldInspectionModal } from '@/modules/possession/components/FieldInspectionModal'
import { RecordCollectorSignModal } from '@/modules/possession/components/RecordCollectorSignModal'
import { SignLockPossessionModal } from '@/modules/possession/components/SignLockPossessionModal'
import {
  UnlockGateStatus,
  PossessionStatusSummary,
  PossessionRecordEntity,
} from '@/modules/possession/interfaces/IPossessionRepository'

// Lazy-loaded heavy tabs per UI guide
const PossessionEvidenceTab = dynamic(
  () => import('@/modules/possession/components/tabs/PossessionEvidenceTab').then((m) => m.PossessionEvidenceTab),
  { ssr: false, loading: () => <SectionSkeleton /> }
)

const PossessionStructuresTab = dynamic(
  () => import('@/modules/possession/components/tabs/PossessionStructuresTab').then((m) => m.PossessionStructuresTab),
  { ssr: false, loading: () => <SectionSkeleton /> }
)

const PossessionDocumentsTab = dynamic(
  () => import('@/modules/possession/components/tabs/PossessionDocumentsTab').then((m) => m.PossessionDocumentsTab),
  { ssr: false, loading: () => <SectionSkeleton /> }
)

const POSSESSION_STAGES: StageStep[] = [
  { code: 'AWAITING_DISPATCH', label: 'Awaiting Dispatch', status: 'pending', order: 1 },
  { code: 'DISPATCHED', label: 'Dispatched', status: 'pending', order: 2 },
  { code: 'CAPTURED', label: 'Captured', status: 'pending', order: 3 },
  { code: 'GEOTAG_VERIFIED', label: 'Geotag Verified', status: 'pending', order: 4 },
  { code: 'SIGNED_LOCKED', label: 'Signed & Locked', status: 'pending', order: 5 },
]

const TRANSITIONS_BY_STATE: Record<string, AvailableTransition[]> = {
  AWAITING_DISPATCH: [
    {
      name: 'dispatch_field_team',
      label: 'Dispatch Field Team (Form-II Wizard)',
      role: 'surveyor',
    },
  ],
  DISPATCHED: [
    {
      name: 'web_field_capture',
      label: 'Record Web Field Inspection',
      role: 'surveyor',
    },
  ],
  CAPTURED: [
    {
      name: 'verify_geotag',
      label: 'Verify Boundary Geofence',
      role: 'surveyor',
    },
    {
      name: 'collector_sign',
      label: 'Record Collector Sign-off',
      role: 'area_office',
    },
  ],
  GEOTAG_VERIFIED: [
    {
      name: 'collector_sign',
      label: 'Record Collector Sign-off',
      role: 'area_office',
    },
    {
      name: 'lock_possession',
      label: 'Sign & Lock (Execute Form-IV)',
      role: 'mine_manager',
    },
  ],
  SIGNED_LOCKED: [],
  INCOMPLETE: [
    {
      name: 're_dispatch',
      label: 'Re-dispatch Field Team',
      role: 'area_office',
    },
    {
      name: 'web_field_capture',
      label: 'Re-inspect Field & Structures',
      role: 'surveyor',
    },
  ],
  REJECTED: [
    {
      name: 're_dispatch',
      label: 'Re-dispatch Field Team',
      role: 'area_office',
    },
    {
      name: 'web_field_capture',
      label: 'Re-inspect & Demarcate Boundary',
      role: 'surveyor',
    },
  ],
}

interface PossessionWorkspaceViewProps {
  proposalId: string
  proposalCode?: string
}

export function PossessionWorkspaceView({
  proposalId,
  proposalCode,
}: PossessionWorkspaceViewProps) {
  const [activeTab, setActiveTab] = useState<string>('overview')
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [fieldInspectionModalOpen, setFieldInspectionModalOpen] = useState(false)
  const [collectorSignModalOpen, setCollectorSignModalOpen] = useState(false)
  const [signLockModalOpen, setSignLockModalOpen] = useState(false)
  const qc = useQueryClient()

  // Canonical RBAC Hooks
  const { roles } = useRole()
  const { hasPermission } = usePermission()
  const effectiveRole = roles[0] || 'surveyor'

  // 1. Query Unlock Gate
  const { data: gateData, isLoading: gateLoading } = useQuery<{ data: UnlockGateStatus }>({
    queryKey: ['possession_unlock_gate', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=unlock_gate`)
      if (!res.ok) throw new Error('Failed to fetch unlock gate status')
      return res.json()
    },
  })

  // 2. Query Status Summary
  const { data: statusData } = useQuery<{ data: PossessionStatusSummary }>({
    queryKey: ['possession_status', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=status`)
      if (!res.ok) throw new Error('Failed to fetch possession status')
      return res.json()
    },
  })

  // 3. Query Possession Records
  const { data: recordsData, isLoading: recordsLoading } = useQuery<{ data: PossessionRecordEntity[] }>({
    queryKey: ['possession_records', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}`)
      if (!res.ok) throw new Error('Failed to fetch possession records')
      return res.json()
    },
  })

  const gateStatus = gateData?.data || null
  const statusSummary = statusData?.data || null
  const latestRecord = recordsData?.data?.[0] || null
  const currentStatus = latestRecord?.status || 'AWAITING_DISPATCH'
  const isTerminal = currentStatus === 'SIGNED_LOCKED'
  const effectiveProposalCode = proposalCode || latestRecord?.proposal_id?.slice(0, 8) || proposalId.slice(0, 8)

  const currentTransitions = TRANSITIONS_BY_STATE[currentStatus] || []

  // Geotag verification mutation
  const verifyGeotagMutation = useMutation({
    mutationFn: async () => {
      if (!latestRecord?.possession_id) {
        throw new Error('No active possession record to verify')
      }
      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_geotag',
          possession_id: latestRecord.possession_id,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to verify boundary geotag')
      return data
    },
    onSuccess: () => {
      toast.success('Boundary geotag verified successfully. Advanced to GEOTAG_VERIFIED.')
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Geotag verification failed')
    },
  })

  const handleAction = (transitionName: string) => {
    if (transitionName === 'dispatch_field_team' || transitionName === 're_dispatch') {
      setDispatchModalOpen(true)
    } else if (
      transitionName === 'web_field_capture' ||
      transitionName === 'sync_offline_capture' ||
      transitionName === 'follow_up_cleared'
    ) {
      setFieldInspectionModalOpen(true)
    } else if (transitionName === 'verify_geotag') {
      verifyGeotagMutation.mutate()
    } else if (transitionName === 'collector_sign' || transitionName === 'record_collector_sign') {
      setCollectorSignModalOpen(true)
    } else if (transitionName === 'lock_possession') {
      setSignLockModalOpen(true)
    } else {
      toast.info(`Executing transition: ${transitionName}`)
    }
  }

  const timelineStages: StageStep[] = React.useMemo(() => {
    if (currentStatus === 'INCOMPLETE') {
      return [
        { code: 'AWAITING_DISPATCH', label: 'Awaiting Dispatch', status: 'done', order: 1 },
        { code: 'DISPATCHED', label: 'Dispatched', status: 'done', order: 2 },
        { code: 'CAPTURED', label: 'Captured', status: 'done', order: 3 },
        { code: 'INCOMPLETE', label: 'Incomplete (Pending Follow-up)', status: 'current', order: 4 },
        { code: 'SIGNED_LOCKED', label: 'Signed & Locked', status: 'pending', order: 5 },
      ]
    }
    if (currentStatus === 'REJECTED') {
      return [
        { code: 'AWAITING_DISPATCH', label: 'Awaiting Dispatch', status: 'done', order: 1 },
        { code: 'DISPATCHED', label: 'Dispatched', status: 'done', order: 2 },
        { code: 'REJECTED', label: 'Rejected (Geofence Failed)', status: 'current', order: 3 },
        { code: 'SIGNED_LOCKED', label: 'Signed & Locked', status: 'pending', order: 4 },
      ]
    }
    const currentOrder = POSSESSION_STAGES.find((s) => s.code === currentStatus)?.order ?? 1
    return POSSESSION_STAGES.map((s) => ({
      ...s,
      status:
        s.code === currentStatus
          ? 'current'
          : (s.order ?? 0) < currentOrder
          ? 'done'
          : 'pending',
    }))
  }, [currentStatus])

  if (gateLoading || recordsLoading) {
    return <SectionSkeleton />
  }

  return (
    <div className="space-y-6">
      {/* Top Bar with Mode and Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-base font-bold">{effectiveProposalCode}</span>
          <Badge variant="outline" className="font-mono text-xs border-primary text-primary">
            {gateStatus?.mode_name || 'Land Acquisition'}
          </Badge>
          <StateBadge state={currentStatus} size="sm" />
          {latestRecord?.possession_id && (
            <Badge variant="secondary" className="font-mono text-xs">
              Ref: {latestRecord.possession_id}
            </Badge>
          )}
        </div>

        <div className="text-xs text-muted-foreground font-mono">
          {statusSummary?.plots_possessed ?? 0} / {statusSummary?.total_plots ?? 0} plots possessed
        </div>
      </div>

      {/* TOP COMMAND CENTER: ProcessActionCenter */}
      <ProcessActionCenter
        entityId={proposalId}
        entityCode={effectiveProposalCode}
        entityTypeLabel="Physical Possession"
        currentStage={currentStatus}
        userRole={effectiveRole}
        availableTransitions={currentTransitions}
        onAction={handleAction}
      />

      {/* TERMINAL STATE BANNER (Screen 5) */}
      {isTerminal && (
        <div className="rounded-lg border border-success bg-success-soft dark:bg-success-soft/30 p-4 text-xs text-success-soft-foreground dark:text-success-soft-foreground space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="h-4 w-4 text-success" />
              Physical Possession Finalised &amp; Immutable (SIGNED_LOCKED)
            </span>
            <Badge className="bg-brand text-white hover:bg-brand text-xs">
              Record Locked
            </Badge>
          </div>
          <p className="text-xs text-success-soft-foreground dark:text-success-soft-foreground leading-relaxed">
            Statutory possession certificate Form-IV executed on ₹10 stamp paper by Mine Manager and District Collector. Plot schedules are locked with status <strong>TAKEN</strong>. Any future boundary corrections require a new legal record referencing this record via <code>superseded_by</code>.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1 font-semibold text-xs">
            <span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> M8 Payment Convergence Unlocked</span>
            <span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> M2 CBA S-11 Vesting Gate Cleared</span>
            <span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> M9/M10 Employment Track Ready</span>
          </div>
        </div>
      )}

      {/* 12-COLUMN ENTERPRISE WORKSPACE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT 8 COLUMNS: TABBED WORKSPACE */}
        <div className="lg:col-span-8 space-y-4">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-4 sm:h-10 p-1">
              <TabsTrigger value="overview" className="text-xs font-semibold">
                Overview &amp; Gates
              </TabsTrigger>
              <TabsTrigger value="evidence" className="text-xs font-semibold">
                GPS &amp; Evidence
              </TabsTrigger>
              <TabsTrigger value="structures" className="text-xs font-semibold">
                Structures (PAF)
              </TabsTrigger>
              <TabsTrigger value="documents" className="text-xs font-semibold">
                Documents (II &amp; IV)
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-4 animate-in fade-in-50 duration-200">
              <PossessionOverviewTab
                proposalId={proposalId}
                gateStatus={gateStatus}
                statusSummary={statusSummary}
              />
            </TabsContent>

            <TabsContent value="evidence" className="mt-4 animate-in fade-in-50 duration-200">
              <PossessionEvidenceTab possession={latestRecord} />
            </TabsContent>

            <TabsContent value="structures" className="mt-4 animate-in fade-in-50 duration-200">
              <PossessionStructuresTab possession={latestRecord} />
            </TabsContent>

            <TabsContent value="documents" className="mt-4 animate-in fade-in-50 duration-200">
              <PossessionDocumentsTab
                possession={latestRecord}
                onLockRecord={() => setSignLockModalOpen(true)}
              />
            </TabsContent>
          </Tabs>
        </div>

        {/* RIGHT 4 COLUMNS: STICKY SIDEBAR */}
        <div className="lg:col-span-4 space-y-6">
          {/* Unlock Gate Status Card */}
          <Card className="border-border bg-card shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Unlock Gate Card
                </span>
                {gateStatus?.can_dispatch ? (
                  <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs ">
                    Unlocked
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs ">
                    Blocked
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">M4 Award:</span>
                <span className="font-medium flex items-center justify-end gap-1">
                  {gateStatus?.award_published ? <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-destructive" aria-hidden />}
                  {gateStatus?.award_published ? 'Published' : 'Pending'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">21-Day Window:</span>
                <span className="font-medium flex items-center justify-end gap-1">
                  {gateStatus?.window_cleared ? <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-destructive" aria-hidden />}
                  {gateStatus?.window_cleared ? 'Expired (0 Obj)' : 'Active Window'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Grievances:</span>
                <span className="font-medium">
                  <span className="flex items-center gap-1">
                    {(gateStatus?.active_grievance_count ?? 0) === 0 ? <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-destructive" aria-hidden />}
                    {(gateStatus?.active_grievance_count ?? 0) === 0 ? '0 Open' : `${gateStatus?.active_grievance_count} Open`}
                  </span>
                </span>
              </div>

              {!isTerminal && (
                <div className="pt-2 border-t space-y-2">
                  <Can permission="possession.dispatch">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setDispatchModalOpen(true)}
                      disabled={!gateStatus?.can_dispatch}
                      className="w-full text-xs gap-1.5"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Open Dispatch Wizard
                    </Button>
                  </Can>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick Desk Action Panel with Canonical RBAC */}
          {!isTerminal && (
            <Card className="border-border bg-card shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Possession Desk Actions
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Can permission="possession.dispatch">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setFieldInspectionModalOpen(true)}
                    className="w-full text-xs justify-start gap-2"
                  >
                    <Camera className="h-3.5 w-3.5 text-primary" />
                    Record Field Inspection
                  </Button>
                </Can>

                {currentStatus === 'CAPTURED' && (
                  <Can permission="possession.dispatch">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => verifyGeotagMutation.mutate()}
                      disabled={verifyGeotagMutation.isPending}
                      className="w-full text-xs justify-start gap-2 border-primary/50 text-primary hover:bg-primary/5"
                    >
                      {verifyGeotagMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Verify Boundary Geotag
                    </Button>
                  </Can>
                )}

                {(currentStatus === 'CAPTURED' || currentStatus === 'GEOTAG_VERIFIED') && (
                  <Can permission="possession.dispatch">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCollectorSignModalOpen(true)}
                      className="w-full text-xs justify-start gap-2"
                    >
                      <FileCheck className="h-3.5 w-3.5 text-primary" />
                      Record Collector Sign-off
                    </Button>
                  </Can>
                )}

                {currentStatus === 'GEOTAG_VERIFIED' && (
                  <Can permission="possession.sign_manager">
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => setSignLockModalOpen(true)}
                      className="w-full text-xs justify-start gap-2 bg-primary text-primary-foreground"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Sign &amp; Lock (Execute Form-IV)
                    </Button>
                  </Can>
                )}
              </CardContent>
            </Card>
          )}

          {/* Approval Tasks Panel */}
          <ApprovalPanel
            currentState={currentStatus}
            actorRole={effectiveRole}
            availableTransitions={currentTransitions}
            reviewTasks={[
              {
                role: 'Colliery Manager',
                status: latestRecord?.manager_signed ? 'approved' : 'pending',
                decidedBy: latestRecord?.manager_signed_by || undefined,
                comment: latestRecord?.manager_signed ? 'Form-IV digital sign-off completed' : 'Awaiting digital signing',
              },
              {
                role: 'District Collector',
                status: latestRecord?.collector_signed ? 'approved' : 'pending',
                decidedBy: latestRecord?.collector_signed_name || undefined,
                comment: latestRecord?.collector_signed
                  ? 'Physical paper signature recorded with scanned proof'
                  : 'Pending external offline signature return',
              },
            ]}
            onAction={handleAction}
          />

          {/* Unified Workflow Timeline */}
          <UnifiedWorkflowTimeline
            moduleCode={MODULE_CODES.POSSESSION}
            entityId={proposalId}
            entityType={CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD}
            stages={timelineStages}
          />
        </div>
      </div>

      {/* Dispatch Wizard Modal */}
      {dispatchModalOpen && (
        <DispatchWizardModal
          open={dispatchModalOpen}
          onOpenChange={setDispatchModalOpen}
          proposalId={proposalId}
          proposalCode={effectiveProposalCode}
          onDispatched={() => {
            qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
            qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
          }}
        />
      )}

      {/* Real Web Field Inspection Modal */}
      {fieldInspectionModalOpen && (
        <FieldInspectionModal
          open={fieldInspectionModalOpen}
          onOpenChange={setFieldInspectionModalOpen}
          proposalId={proposalId}
          possessionId={latestRecord?.possession_id}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
            qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
          }}
        />
      )}

      {/* Record Collector Paper Signature Modal */}
      {collectorSignModalOpen && latestRecord && (
        <RecordCollectorSignModal
          open={collectorSignModalOpen}
          onOpenChange={setCollectorSignModalOpen}
          possessionId={latestRecord.possession_id}
          proposalId={proposalId}
          onRecorded={() => {
            qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
            qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
          }}
        />
      )}

      {/* Sign & Lock Possession Modal */}
      {signLockModalOpen && latestRecord && (
        <SignLockPossessionModal
          open={signLockModalOpen}
          onOpenChange={setSignLockModalOpen}
          possessionId={latestRecord.possession_id}
          proposalId={proposalId}
          acqModeId={gateStatus?.acq_mode_id ?? 1}
          onLocked={() => {
            qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
            qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
            qc.invalidateQueries({ queryKey: ['possession_unlock_gate', proposalId] })
          }}
        />
      )}
    </div>
  )
}
