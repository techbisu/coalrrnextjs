'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, StateBadge } from '@/shared/components/coalrr'
import { ManualMilestonePanel, type Milestone } from '@/shared/components/coalrr/ManualMilestonePanel'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { formatNumber, calculateAge } from '@/lib/utils/formatters'
import {
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
import { employmentConfig } from '@/core/config/employment.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { GenericWorkflowActionCenter } from '@/shared/components/coalrr/workflow/GenericWorkflowActionCenter'
import { UnifiedWorkflowTimeline } from '@/shared/components/coalrr/workflow/UnifiedWorkflowTimeline'
import { StageProgressLine } from '@/shared/components/coalrr/workflow/StageProgressLine'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { DownloadDossierButton } from '@/shared/components/coalrr/dossier/DownloadDossierButton'
import { MedicalBoardPanel } from '@/shared/components/coalrr/employment/MedicalBoardPanel'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Progress } from '@/shared/components/ui/progress'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  Lock,
  Loader2,
  BarChart3,
  FileText,
  Clock,
  Award,
  Briefcase,
  CheckCircle,
  XCircle,
  Copy,
  ExternalLink,
  ListChecks,
  FileCheck2,
  Scale,
  ShieldCheck,
  Download,
  User,
  MapPin,
  Phone,
  GraduationCap,
  Building2,
  UserCheck,
  Info,
  Stethoscope,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

// ─── Types ─────────────────────────────────────────────────────

interface Contribution {
  contribution_id?: string
  share_acres: string
  claimant_name: string
  plot_number: string
  khatian_no?: string
  mouza?: string
  status?: string
}

interface TemporalFormIX {
  proj_cd: string
  project_name: string
  total_project_area_acres: number
  consumed_acres: number
  remaining_acres: number
  consumption_percentage: number
}

interface TemporalFormX {
  proj_cd: string
  project_name: string
  sanctioned_jobs: number
  consumed_jobs: number
  remaining_jobs: number
  quota_exhaustion_percentage: number
  quota_position_label: string
}

interface EmploymentApp {
  id: string
  application_id: string
  application_code: string
  project_id: string
  projectName: string
  nominee_name: string
  nominee_gender?: string
  nominee_category?: string
  nominee_dob?: string | null
  nominee_phone?: string | null
  nominee_address?: string | null
  nominee_education?: string | null
  form_v_data?: any
  form_vi_data?: any
  nominee_pan_hash?: string | null
  state: string
  job_serial_no?: number | null
  job_serial_code?: string | null
  pool_id?: string | null
  nominee_pool?: {
    pool_id: string
  } | null
  screening_data?: Record<string, any>

  // Temporal data
  form_ix?: TemporalFormIX
  form_x?: TemporalFormX
  form_ix_balance_acres: string
  form_x_balance_jobs: number

  // Live threshold
  livePooledAcreage: string
  threshold: string
  hasCrossedThreshold: boolean
  remainingToThreshold: string
  apply_button_unlocked: boolean
  exception_flags: string | null
  contributionCount: number
  contributions: Contribution[]
  entry_ts: string
  updt_ts?: string | null
}

interface GateCheckItem {
  gate_no: number
  code: string
  title: string
  status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' | 'PENDING'
  message: string
  details?: Record<string, unknown>
}

interface GateCheckResponse {
  application_id: string
  application_code: string
  all_gates_passed: boolean
  can_appoint: boolean
  current_state: string
  gates: GateCheckItem[]
}

// ─── Canonical 9-State Configuration ──────────────────────────

const CANONICAL_STATES = [
  'POOLING',
  'THRESHOLD_MET',
  'FORM_V_SUBMITTED',
  'UNIT_VERIFICATION',
  'AREA_VERIFICATION',
  'HQ_SCREENING',
  'WEBSITE_PUBLICATION',
  'APPOINTED',
  'REJECTED',
] as const

const LINEAR_STEP_SEQUENCE = [
  'POOLING',
  'THRESHOLD_MET',
  'FORM_V_SUBMITTED',
  'UNIT_VERIFICATION',
  'AREA_VERIFICATION',
  'HQ_SCREENING',
  'WEBSITE_PUBLICATION',
  'APPOINTED',
] as const

const STATE_CONFIG: Record<string, { color: string; label: string; stepOrder: number }> = {
  POOLING: { color: 'bg-muted text-foreground border-border', label: 'Pooling', stepOrder: 1 },
  THRESHOLD_MET: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Threshold Met', stepOrder: 2 },
  FORM_V_SUBMITTED: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Form-V Submitted', stepOrder: 3 },
  UNIT_VERIFICATION: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Unit Verification', stepOrder: 4 },
  AREA_VERIFICATION: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Area Verification', stepOrder: 5 },
  HQ_SCREENING: { color: 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300', label: 'HQ Screening', stepOrder: 6 },
  WEBSITE_PUBLICATION: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Website Publication', stepOrder: 7 },
  APPOINTED: { color: 'bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300', label: 'Appointed', stepOrder: 8 },
  REJECTED: { color: 'bg-destructive-50 text-destructive-700 border-destructive-300 dark:bg-destructive-950/40 dark:text-destructive-300', label: 'Rejected', stepOrder: 9 },

  // Legacy canonical display metadata
  DRAFTING: { color: 'bg-muted text-foreground border-border', label: 'Drafting', stepOrder: 1 },
  SUBMITTED: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Submitted', stepOrder: 3 },
  MATH_VERIFICATION: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Math Verification', stepOrder: 4 },
  CL4_CHECKLIST: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'CL-4 Checklist', stepOrder: 5 },
  AWAITING_HQ: { color: 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300', label: 'Awaiting HQ', stepOrder: 6 },
  TRANSPARENCY_WINDOW: { color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', label: 'Transparency Window', stepOrder: 7 },
  COMPLETED: { color: 'bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300', label: 'Completed', stepOrder: 8 },
}

async function fetchEmploymentApps(): Promise<EmploymentApp[]> {
  const r = await fetch('/api/employment')
  if (!r.ok) throw new Error('Failed to load employment applications')
  return r.json()
}

async function fetchApplicationGates(id: string): Promise<GateCheckResponse> {
  const r = await fetch(`/api/employment/${id}/gates`)
  if (!r.ok) throw new Error('Failed to load application gate status')
  return r.json()
}

// ─── Main Component ────────────────────────────────────────────

export function EmploymentView() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const idFromUrl = searchParams.get('id') || searchParams.get('poolId')
  const t = useAppTranslation('employment')
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<'dossier' | 'checklist' | 'gates' | 'medical' | 'milestones'>('dossier')

  // Document workspace modal state
  const [docWorkspaceOpen, setDocWorkspaceOpen] = React.useState(false)
  const [selectedDocTemplate, setSelectedDocTemplate] = React.useState<string>(DOCUMENT_TEMPLATES.FORM_V)

  // Appointment dialog state
  const [appointDialogOpen, setAppointDialogOpen] = React.useState(false)
  const [postTitle, setPostTitle] = React.useState('General Mazdoor (Cat-I)')
  const [unitCd, setUnitCd] = React.useState('UNIT-01')
  const [joiningDate, setJoiningDate] = React.useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  )

  const { data: apps, isLoading } = useQuery({
    queryKey: ['employment'],
    queryFn: fetchEmploymentApps,
  })

  // Auto-select application from URL (?id=... or ?poolId=...) or fallback to first
  React.useEffect(() => {
    if (!apps || apps.length === 0) {
      setSelectedId(null)
      return
    }

    if (idFromUrl) {
      const matched = apps.find(
        (a) =>
          a.id === idFromUrl ||
          a.application_id === idFromUrl ||
          a.application_code === idFromUrl ||
          a.pool_id === idFromUrl ||
          a.nominee_pool?.pool_id === idFromUrl
      )
      if (matched) {
        if (selectedId !== matched.id) {
          setSelectedId(matched.id)
        }
        return
      }
    }

    if (!selectedId || !apps.some((a) => a.id === selectedId || a.application_id === selectedId)) {
      setSelectedId(apps[0].id)
    }
  }, [apps, idFromUrl, selectedId])

  const selected = React.useMemo(() => {
    if (!apps || apps.length === 0 || !selectedId) return null
    return (
      apps.find(
        (a) =>
          a.id === selectedId ||
          a.application_id === selectedId ||
          a.application_code === selectedId ||
          a.pool_id === selectedId ||
          a.nominee_pool?.pool_id === selectedId
      ) ?? null
    )
  }, [apps, selectedId])

  // Live 8-Gate checklist query
  const { data: gateData, isLoading: gatesLoading, refetch: refetchGates } = useQuery({
    queryKey: ['employment-gates', selected?.id],
    queryFn: () => fetchApplicationGates(selected!.id),
    enabled: !!selected?.id,
    refetchInterval: 15000,
  })

  // Appoint mutation
  const appointMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('No application selected')
      const r = await fetch(`/api/employment/${selected.id}/appoint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          post_title: postTitle,
          unit_cd: unitCd,
          joining_date: joiningDate,
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to appoint nominee')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('appointment_confirmed', 'Nominee Appointed Successfully!'), {
        description: `Permanent Job Serial Allocated: ${data.job_serial_code}`,
      })
      setAppointDialogOpen(false)
      qc.invalidateQueries({ queryKey: ['employment'] })
      qc.invalidateQueries({ queryKey: ['employment-gates', selected?.id] })
    },
    onError: (err: Error) => {
      toast.error(t('appointment_failed', 'Appointment Rejected'), {
        description: err.message,
      })
    },
  })

  // Milestones query & mutation for offline CMD Sanction Orders, Board Resolutions, etc.
  const { data: milestones = [], refetch: refetchMilestones } = useQuery<Milestone[]>({
    queryKey: ['milestones', CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, selected?.id],
    queryFn: async () => {
      if (!selected?.id) return []
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}/${selected.id}`)
      if (!res.ok) return []
      const data = await res.json()
      return data.milestones || []
    },
    enabled: Boolean(selected?.id),
  })

  const addMilestoneMutation = useMutation({
    mutationFn: async (data: any) => {
      if (!selected?.id) return
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}/${selected.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.message || 'Failed to record milestone')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Statutory milestone recorded successfully')
      refetchMilestones()
      qc.invalidateQueries({ queryKey: ['employment'] })
      qc.invalidateQueries({ queryKey: ['employment-gates', selected?.id] })
      qc.invalidateQueries({ queryKey: ['workflow-header'] })
    },
    onError: (e: any) => toast.error('Failed to record milestone', { description: e.message }),
  })

  if (isLoading) {
    return (
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 h-96 animate-pulse rounded-lg bg-muted" />
        <div className="col-span-12 lg:col-span-4 h-96 animate-pulse rounded-lg bg-muted" />
      </div>
    )
  }

  // Dynamic Form-IX and Form-X data from temporal ledger
  const formIX = selected?.form_ix
  const formX = selected?.form_x

  const totalAreaAcres = formIX?.total_project_area_acres ?? 100
  const consumedAreaAcres = formIX?.consumed_acres ?? Number(selected?.form_ix_balance_acres || 0)
  const formIXPct = totalAreaAcres > 0 ? Math.min(100, (consumedAreaAcres / totalAreaAcres) * 100) : 0

  const totalSanctionedJobs = formX?.sanctioned_jobs ?? 50
  const consumedJobs = formX?.consumed_jobs ?? (totalSanctionedJobs - (selected?.form_x_balance_jobs ?? 0))
  const remainingJobs = formX?.remaining_jobs ?? (selected?.form_x_balance_jobs ?? 0)
  const formXPct = totalSanctionedJobs > 0 ? Math.min(100, (consumedJobs / totalSanctionedJobs) * 100) : 0

  const isAppointed = selected?.state === EMPLOYMENT_STATES.APPOINTED || !!selected?.job_serial_code
  const permanentSerial =
    selected?.job_serial_code ||
    (isAppointed ? `JOB/${selected?.project_id}/${String(selected?.job_serial_no || 1).padStart(4, '0')}` : null)

  const openDocumentWorkspace = (templateCode: string) => {
    setSelectedDocTemplate(templateCode)
    setDocWorkspaceOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/40 pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-warning-600 dark:text-warning-400" />
            {t('title', 'M10 Employment Verification & Statutory Appointment Workspace')}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t(
              'subtitle',
              'Comprehensive Colliery Desk: Dossier, Statutory Clearances, Live 10-Gate Vetting, and Unified Tier Workflow'
            )}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => router.push('/nomination')}
        >
          <ArrowLeft className="h-4 w-4" />
          {t('back_to_directory', 'Back to Nominee Pool Directory')}
        </Button>
      </div>

      {!selected ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-muted/10 p-12 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warning-500/10 text-warning-600 dark:text-warning-400">
            <Briefcase className="h-7 w-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-lg font-bold text-foreground">
              {t('no_application_selected', 'No Employment Application Selected')}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t(
                'no_app_selected_desc',
                'Select a candidate with a submitted application directly from the Nominee Pool Directory to inspect their verification dossier, 8-gate compliance, and statutory appointment.'
              )}
            </p>
          </div>
          <Button
            className="gap-2 bg-brand text-white hover:bg-brand/90 font-semibold"
            onClick={() => router.push('/nomination')}
          >
            <Users className="h-4 w-4" />
            {t('go_to_directory', 'Go to Nominee Pool Directory')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6 items-start">
          {/* ═══════════════════════════════════════════════════════════════════
              MAIN VERIFICATION DOSSIER & WORKSPACE (cols 1-8)
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            <div className="space-y-4">
              {/* Stepper Header */}
              <div className="rounded-xl border border-border bg-card p-4 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      {selected.nominee_name} — <span className="font-mono text-sm">{selected.application_code}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {selected.projectName} · Stage: <strong>{STATE_CONFIG[selected.state]?.label ?? selected.state}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {(selected.pool_id || selected.nominee_pool?.pool_id) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5 text-xs font-medium"
                        onClick={() => router.push(`/nomination/${selected.pool_id || selected.nominee_pool?.pool_id}`)}
                      >
                        <Users className="h-3.5 w-3.5 text-brand" />
                        View Nominee Pool ({formatNumber(selected.livePooledAcreage, 4)} ac)
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Button>
                    )}
                    <Badge variant="outline" className={cn('text-xs', STATE_CONFIG[selected.state]?.color)}>
                      {STATE_CONFIG[selected.state]?.label ?? selected.state}
                    </Badge>
                  </div>
                </div>

                {/* Canonical Workflow Stage Progress Bar (DEC-40) */}
                <StageProgressLine
                  workflowCode={MODULE_CODES.EMPLOYMENT_APP}
                  currentStateCode={selected.state}
                />

                {/* Statutory Document Quick Downloads */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50 text-xs">
                  <span className="text-xs font-semibold text-muted-foreground mr-1 flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5" /> Statutory Documents:
                  </span>
                  <Button variant="outline" size="sm" asChild className="h-7 text-xs gap-1.5 font-medium">
                    <a
                      href={`/api/employment/documents/download-form-v?application_id=${selected.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5 text-brand" />
                      Download Form-V (PDF)
                    </a>
                  </Button>
                  <Button variant="outline" size="sm" asChild className="h-7 text-xs gap-1.5 font-medium">
                    <a
                      href={`/api/employment/documents/download-form-vi?application_id=${selected.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5 text-brand" />
                      Download Form-VI (PDF)
                    </a>
                  </Button>
                  <Button variant="outline" size="sm" asChild className="h-7 text-xs gap-1.5 font-medium">
                    <a
                      href={`/api/employment/documents/download-acknowledgment?application_id=${selected.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5 text-brand" />
                      Download Acknowledgment (PDF)
                    </a>
                  </Button>
                  {isAppointed && (
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs gap-1.5 font-medium border-success-500/50 bg-success-50/50 text-success-800 dark:bg-success-950/30 dark:text-success-300 hover:bg-success-100">
                      <a
                        href={`/api/employment/documents/download-appointment-letter?application_id=${selected.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-3.5 w-3.5 text-success-600" />
                        Download Appointment Order (PDF)
                      </a>
                    </Button>
                  )}
                  <DownloadDossierButton
                    entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                    entityId={selected.id}
                    scheduleCodeOrRef={selected.application_code}
                    state={selected.state}
                    label="Download Dossier (.ZIP)"
                    size="sm"
                    className="h-7 text-xs gap-1.5 font-medium border-brand-soft-ring dark:border-brand-foreground-strong text-brand-foreground-strong dark:text-brand-soft hover:bg-brand-soft dark:hover:bg-brand-foreground-strong/40 ml-auto"
                  />
                </div>
              </div>

              {/* 5 Tabs: Dossier, Checklist, Statutory Gates, Medical Board, Milestones */}
              <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-full space-y-4">
                <TabsList className="grid w-full grid-cols-5">
                  <TabsTrigger value="dossier" className="text-xs gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    Dossier &amp; Forms
                  </TabsTrigger>
                  <TabsTrigger value="checklist" className="text-xs gap-1.5">
                    <ListChecks className="h-3.5 w-3.5" />
                    Checklist
                  </TabsTrigger>
                  <TabsTrigger value="gates" className="text-xs gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Statutory Gates
                  </TabsTrigger>
                  <TabsTrigger value="medical" className="text-xs gap-1.5">
                    <Stethoscope className="h-3.5 w-3.5" />
                    Medical Board
                  </TabsTrigger>
                  <TabsTrigger value="milestones" className="text-xs gap-1.5">
                    <Award className="h-3.5 w-3.5" />
                    Milestones
                  </TabsTrigger>
                </TabsList>

                {/* ─── TAB 1: DOSSIER & STATUTORY FORMS ─── */}
                <TabsContent value="dossier" className="space-y-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                  {/* Candidate Bio Particulars (Form-V Data) */}
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                      <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                        <User className="h-4 w-4 text-brand" />
                        Candidate Bio-Data &amp; Particulars (Form-V Intake)
                      </h4>
                      <Badge variant="outline" className="text-xs font-mono border-brand-soft-ring text-brand-soft-foreground">
                        {selected.application_code}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Nominee Name</p>
                        <p className="font-bold text-foreground mt-0.5 truncate">{selected.nominee_name}</p>
                      </div>
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Father / Husband</p>
                        <p className="font-bold text-foreground mt-0.5 truncate">
                          {selected.form_v_data?.nominee_father_name || '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold">DOB &amp; Age</p>
                        <p className="font-bold text-foreground mt-0.5">
                          {selected.nominee_dob
                            ? `${selected.nominee_dob.split('T')[0]} (${calculateAge(selected.nominee_dob) ?? '—'} yrs)`
                            : selected.form_v_data?.nominee_dob
                              ? `${selected.form_v_data.nominee_dob} (${calculateAge(selected.form_v_data.nominee_dob) ?? '—'} yrs)`
                              : '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Gender / Category</p>
                        <p className="font-bold text-foreground mt-0.5">
                          {selected.nominee_gender === 'F' ? 'Female' : selected.nominee_gender === 'T' ? 'Transgender' : 'Male'} · {selected.nominee_category || 'General'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1">
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold flex items-center gap-1">
                          <GraduationCap className="h-3 w-3" /> Education &amp; Skills
                        </p>
                        <p className="font-medium text-foreground mt-0.5">
                          {selected.nominee_education || selected.form_v_data?.nominee_education || 'Standard'}{' '}
                          {selected.form_v_data?.technical_skills && (
                            <span className="text-muted-foreground font-normal">
                              ({selected.form_v_data.technical_skills})
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold flex items-center gap-1">
                          <Phone className="h-3 w-3" /> Phone &amp; Address
                        </p>
                        <p className="font-medium text-foreground mt-0.5 truncate">
                          {selected.nominee_phone || '—'} · {selected.nominee_address || '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Identification Marks</p>
                        <p className="font-medium text-foreground mt-0.5 truncate text-xs">
                          1. {selected.form_v_data?.identification_mark_1 || 'None declared'}
                          {selected.form_v_data?.identification_mark_2 && ` | 2. ${selected.form_v_data.identification_mark_2}`}
                        </p>
                      </div>
                    </div>

                    {/* Relative & Witnesses Sub-Panel */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                      <div className="rounded-lg border border-border/60 bg-muted/10 p-2.5 space-y-1">
                        <p className="text-xs text-muted-foreground uppercase font-semibold flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-brand" /> ECL Employee Relative Declaration
                        </p>
                        {selected.form_v_data?.relative_ecl_employee ? (
                          <div className="text-xs text-foreground space-y-0.5">
                            <p className="font-semibold text-brand">
                              {selected.form_v_data.relative_ecl_employee.name} ({selected.form_v_data.relative_ecl_employee.relationship})
                            </p>
                            <p className="text-muted-foreground">
                              {selected.form_v_data.relative_ecl_employee.designation} · {selected.form_v_data.relative_ecl_employee.colliery}
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">No close relative declared employed in ECL</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-border/60 bg-muted/10 p-2.5 space-y-1">
                        <p className="text-xs text-muted-foreground uppercase font-semibold flex items-center gap-1">
                          <UserCheck className="h-3 w-3 text-success-600" /> Form-VI Permanent ECL Witnesses
                        </p>
                        {selected.form_vi_data?.witness_1 || selected.form_vi_data?.witness_2 ? (
                          <div className="text-xs text-foreground space-y-1">
                            {selected.form_vi_data.witness_1 && (
                              <p className="truncate">
                                <strong>1. {selected.form_vi_data.witness_1.name}</strong> ({selected.form_vi_data.witness_1.designation}, UM: {selected.form_vi_data.witness_1.um_no})
                              </p>
                            )}
                            {selected.form_vi_data.witness_2 && (
                              <p className="truncate">
                                <strong>2. {selected.form_vi_data.witness_2.name}</strong> ({selected.form_vi_data.witness_2.designation}, UM: {selected.form_vi_data.witness_2.um_no})
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">Witness particulars captured on physical signed Form-VI</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Contributing Land Schedule & Pooled Plots Table */}
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                      <div>
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <Scale className="h-4 w-4 text-success-600" />
                          Contributing Land Plots &amp; Nominee Pool Schedule
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Itemized co-sharer land shares pooled under Coal India R&amp;R Policy 2012 §164.04
                        </p>
                      </div>
                      <Badge variant="outline" className="text-xs font-mono border-success-300 bg-success-50 text-success-800 dark:bg-success-950/40 dark:text-success-300">
                        Total: {formatNumber(selected.livePooledAcreage, 4)} / 2.0000 ac
                      </Badge>
                    </div>

                    {selected.contributions && selected.contributions.length > 0 ? (
                      <div className="rounded-lg border border-border overflow-hidden">
                        <Table>
                          <TableHeader className="bg-muted/40">
                            <TableRow>
                              <TableHead className="text-xs font-semibold h-8">Plot No</TableHead>
                              <TableHead className="text-xs font-semibold h-8">Khatian No</TableHead>
                              <TableHead className="text-xs font-semibold h-8">Mouza</TableHead>
                              <TableHead className="text-xs font-semibold h-8">Landowner / Claimant</TableHead>
                              <TableHead className="text-xs font-semibold h-8 text-right">Contributed (Acres)</TableHead>
                              <TableHead className="text-xs font-semibold h-8 text-center">Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {selected.contributions.map((c, idx) => (
                              <TableRow key={c.contribution_id || idx} className="text-xs hover:bg-muted/20">
                                <TableCell className="font-mono font-medium py-2">
                                  {formatPlotHumanReadable({ plotNumber: c.plot_number })}
                                </TableCell>
                                <TableCell className="font-mono py-2">
                                  {formatKhatianHumanReadable({ khatianNo: c.khatian_no })}
                                </TableCell>
                                <TableCell className="py-2">
                                  {formatMouzaWithJl(c.mouza, (c as any).jl_no)}
                                </TableCell>
                                <TableCell className="font-medium py-2">{c.claimant_name}</TableCell>
                                <TableCell className="font-mono font-bold text-right py-2">
                                  {formatNumber(Number(c.share_acres || 0), 4)} ac
                                </TableCell>
                                <TableCell className="text-center py-2">
                                  <Badge variant="outline" className="text-xs px-1.5 py-0 border-success-300 text-success-700 bg-success-50 dark:bg-success-950/40">
                                    {c.status || 'ACTIVE'}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-border/80 bg-muted/10 p-4 text-center text-xs text-muted-foreground">
                        {selected.contributionCount} family share(s) contributing a total of {formatNumber(selected.livePooledAcreage, 4)} acres.
                      </div>
                    )}
                  </div>

                  {/* Temporal Form-IX & Form-X Bars */}
                  <div className="rounded-xl border border-border/60 bg-muted/10 p-4 space-y-3">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Scale className="h-4 w-4 text-success-600" />
                      Temporal Ledger Quota Tracking (M73 Ledger Invariant)
                    </h4>

                    {/* Form-IX: Land Deducted */}
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium flex items-center gap-1.5">
                          <BarChart3 className="h-3.5 w-3.5 text-success-600" />
                          Form-IX: Project Land Deducted for Employment
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatNumber(consumedAreaAcres, 4)} / {formatNumber(totalAreaAcres, 4)} ac
                        </span>
                      </div>
                      <Progress value={formIXPct} className="h-2" />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{formIXPct.toFixed(1)}% land consumed</span>
                        <span>{formatNumber(totalAreaAcres - consumedAreaAcres, 4)} ac remaining</span>
                      </div>
                    </div>

                    {/* Form-X: Jobs Deducted */}
                    <div className="space-y-1 text-xs pt-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-warning-600" />
                          Form-X: Project Employment Quota Consumption
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {consumedJobs} / {totalSanctionedJobs} jobs
                        </span>
                      </div>
                      <Progress value={formXPct} className="h-2" />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{formXPct.toFixed(1)}% quota exhausted</span>
                        <span className="font-semibold text-foreground">{remainingJobs} jobs remaining</span>
                      </div>
                    </div>
                  </div>

                  
                </TabsContent>

                {/* ─── TAB 2: DOCUMENT CHECKLIST & ATTACHMENTS ─── */}
                <TabsContent value="checklist" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                  <GenericChecklistWorkspace
                    moduleCode={MODULE_CODES.EMPLOYMENT_APP}
                    checkableType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                    checkableId={selected.id}
                    userId={selected.id}
                    title="M10 Statutory Clearances & Document Checklist"
                    description="Dynamic rules engine managing operational compliance, medical fitness, and legal verification"
                    onChanged={() => {
                      qc.invalidateQueries({ queryKey: ['employment'] })
                      qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
                      qc.invalidateQueries({ queryKey: ['checklist'] })
                    }}
                  />
                </TabsContent>

                {/* ─── TAB 3: 8-GATE STATUTORY VETTING RULES ─── */}
                <TabsContent value="gates" className="space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
                    <div className="flex items-center justify-between border-b border-border/60 pb-3">
                      <div>
                        <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <ShieldCheck className="h-5 w-5 text-success-600" />
                          Live 10-Gate Statutory Verification (`check_application_gates`)
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {selected.state === EMPLOYMENT_STATES.APPOINTED
                            ? t(
                                'gates_post_appointment_desc',
                                'Historical statutory verification record — nominee has already been appointed and permanent job serial allocated.'
                              )
                            : t(
                                'gates_pre_appointment_desc',
                                'Every gate must PASS before the atomic appointment procedure unlocks.'
                              )}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => refetchGates()}
                        className="h-7 text-xs gap-1"
                      >
                        <Clock className="h-3 w-3" /> Re-evaluate
                      </Button>
                    </div>

                    {selected.state === EMPLOYMENT_STATES.APPOINTED && (
                      <Alert className="border-success-300 bg-success-50/70 dark:border-success-800 dark:bg-success-950/30">
                        <CheckCircle2 className="h-4 w-4 text-success-600" />
                        <AlertDescription className="text-xs text-success-800 dark:text-success-300">
                          <strong>{t('gates_appointment_completed_title', 'Appointment Completed — Terminal Record.')}</strong>{' '}
                          {t(
                            'gates_appointment_completed_desc',
                            'All statutory gates were cleared prior to appointment. Pool acreage and job quota are permanently consumed.'
                          )}
                          {permanentSerial ? ` (${permanentSerial})` : ''}
                        </AlertDescription>
                      </Alert>
                    )}

                    {gatesLoading ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-warning-600" />
                        <p className="text-xs text-muted-foreground">Evaluating 8 statutory gates in real-time...</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {gateData?.gates.map((g) => {
                          const isPassed = g.status === 'PASSED'
                          const isNA = g.status === 'NOT_APPLICABLE'
                          const isFailed = g.status === 'FAILED'
                          const isPending = g.status === 'PENDING'

                          let icon = <Clock className="h-4 w-4 text-warning-600 shrink-0" />
                          let badgeClass = 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300'

                          if (isPassed) {
                            icon = <CheckCircle className="h-4 w-4 text-success-600 shrink-0" />
                            badgeClass = 'bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300'
                          } else if (isNA) {
                            icon = <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                            badgeClass = 'bg-muted text-muted-foreground border-border'
                          } else if (isPending) {
                            icon = <Clock className="h-4 w-4 text-warning-600 shrink-0" />
                            badgeClass = 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300'
                          } else if (isFailed) {
                            icon = <XCircle className="h-4 w-4 text-destructive-600 shrink-0" />
                            badgeClass = 'bg-destructive-50 text-destructive-700 border-destructive-300 dark:bg-destructive-950/40 dark:text-destructive-300'
                          }

                          return (
                            <div
                              key={g.gate_no}
                              className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card p-3 transition hover:bg-muted/20"
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="mt-0.5">{icon}</div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-foreground">
                                      Gate {g.gate_no}: {g.title}
                                    </span>
                                  </div>
                                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{g.message}</p>
                                </div>
                              </div>
                              <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold border ${badgeClass}`}>
                                {g.status}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ─── TAB 4: MEDICAL BOARD & FITNESS ─── */}
                <TabsContent value="medical" className="space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                  <MedicalBoardPanel
                    applicationId={selected.id}
                    currentState={selected.state}
                    screeningData={selected.screening_data}
                    onUpdate={() => {
                      qc.invalidateQueries({ queryKey: ['employment', selected.id] })
                      qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
                    }}
                  />
                </TabsContent>

                {/* ─── TAB 5: STATUTORY MILESTONES & APEX SANCTIONS ─── */}
                <TabsContent value="milestones" className="space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                  <Card className="border-border shadow-xs">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <Award className="h-4 w-4 text-success-600" />
                        Statutory Milestones &amp; Apex Sanctions
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground">
                        Record offline CMD Sanction Orders, Corporate Board Resolutions, and Gazette Publication clearances for this candidate dossier.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <ManualMilestonePanel
                        entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                        entityId={selected.id}
                        milestones={milestones}
                        readOnly={false}
                        onAddSubmit={async (m) => {
                          await addMilestoneMutation.mutateAsync(m)
                        }}
                      />
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              WORKFLOW & APPOINTMENT EXECUTION COLUMN (cols 9-12, 4 cols)
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Review Tier Forward / Return Center */}
            <GenericWorkflowActionCenter
              entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
              entityId={selected.id}
              onNavigateTab={(tab) => {
                if (tab === 'checklist' || tab === 'gates' || tab === 'medical' || tab === 'milestones') {
                  setActiveTab(tab)
                }
              }}
              onActionSuccess={() => {
                qc.invalidateQueries({ queryKey: ['employment'] })
                qc.invalidateQueries({ queryKey: ['workflow-header'] })
                qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
              }}
            />

            {/* Unified Workflow Timeline & Audit Trail (DEC-40) */}
            <UnifiedWorkflowTimeline
              entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
              entityId={selected.id}
              moduleCode={MODULE_CODES.EMPLOYMENT_APP}
              defaultOpen={false}
              sortOrder="desc"
              showStepper={false}
            />

            {/* Permanent Serial Number Card */}
            <SectionCard
              title={t('permanent_serial_title', 'Permanent Job Serial Code')}
              icon={Award}
              description={t('permanent_serial_desc', 'Statutory employee identifier upon appointment')}
            >
              <div className="space-y-3">
                {permanentSerial ? (
                  <div className="rounded-lg border border-success-300 bg-success-50/60 dark:bg-success-950/20 p-4 text-center space-y-1">
                    <p className="text-xs uppercase tracking-wider font-semibold text-success-800 dark:text-success-300">
                      {t('serial_allocated', 'Allocated Job Serial Code')}
                    </p>
                    <div className="flex items-center justify-center gap-2">
                      <p className="font-mono text-xl font-bold tracking-wide text-success-900 dark:text-success-200">
                        {permanentSerial}
                      </p>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-success-700"
                        onClick={() => {
                          navigator.clipboard.writeText(permanentSerial)
                          toast.success('Serial code copied to clipboard')
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="text-xs text-success-700 dark:text-success-400">
                      {t('serial_permanent_notice', 'Immutable record in disbursement.entitlement_ledger')}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center space-y-1">
                    <Lock className="mx-auto h-5 w-5 text-muted-foreground/60 mb-1" />
                    <p className="text-xs font-semibold text-foreground">
                      {t('serial_pending', 'Serial Code Pending Allocation')}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono">
                      JOB/{selected.project_id}/[NNNN]
                    </p>
                    <p className="text-xs text-muted-foreground/80">
                      Allocated atomically when all 8 gates pass and Appoint is clicked.
                    </p>
                  </div>
                )}

                {/* Quota Position */}
                <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2 text-xs flex justify-between items-center">
                  <span className="text-muted-foreground">{t('quota_position', 'Quota Position')}:</span>
                  <span className="font-semibold text-foreground">
                    {isAppointed
                      ? `${selected.job_serial_no || 1} of ${totalSanctionedJobs}`
                      : `${remainingJobs} of ${totalSanctionedJobs} remaining`}
                  </span>
                </div>
              </div>
            </SectionCard>

            {/* Appointment Execution Action */}
            <SectionCard
              title={t('appointment_execution', 'Appointment Execution')}
              icon={Briefcase}
            >
              <div className="space-y-4">
                {isAppointed ? (
                  <div className="space-y-3">
                    <Alert className="border-success-300 bg-success-50 dark:border-success-800 dark:bg-success-950/40">
                      <CheckCircle2 className="h-4 w-4 text-success-600" />
                      <AlertDescription className="text-xs text-success-800 dark:text-success-300">
                        <strong>Nominee Appointed.</strong> This application has reached the terminal APPOINTED stage. Quota and land acreage have been consumed.
                      </AlertDescription>
                    </Alert>
                    <Button asChild className="w-full bg-success-600 hover:bg-success-700 text-white gap-2 font-semibold">
                      <a
                        href={`/api/employment/documents/download-appointment-letter?application_id=${selected.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-4 w-4" /> Download Official Appointment Order (PDF)
                      </a>
                    </Button>
                  </div>
                ) : (
                  <>
                    {/* Stage-Aware Status Banner */}
                    {(() => {
                      const state = selected?.state;
                      const gatesPassed = gateData?.all_gates_passed;
                      const canAppoint = gateData?.can_appoint;
                      
                      // Stage-aware status messages
                      if (state === EMPLOYMENT_STATES.APPOINTED) {
                        return (
                          <Alert className="border-success-300 bg-success-50 dark:border-success-800 dark:bg-success-950/40">
                            <CheckCircle2 className="h-4 w-4 text-success-600" />
                            <AlertDescription className="text-xs text-success-800 dark:text-success-300">
                              <strong>Nominee Appointed.</strong> Application has reached terminal APPOINTED stage.
                            </AlertDescription>
                          </Alert>
                        );
                      }
                      
                      if (state === EMPLOYMENT_STATES.WEBSITE_PUBLICATION) {
                        if (gatesPassed && canAppoint) {
                          return (
                            <Alert className="border-success-300 bg-success-50/60 dark:border-success-800 dark:bg-success-950/30">
                              <CheckCircle className="h-4 w-4 text-success-600" />
                              <AlertDescription className="text-xs text-success-800 dark:text-success-300">
                                <strong>All 10 Gates Cleared.</strong> Candidate is fully verified and ready for atomic appointment.
                              </AlertDescription>
                            </Alert>
                          );
                        }
                        return (
                          <Alert className="border-warning-300 bg-warning-50/60 dark:border-warning-800 dark:bg-warning-950/20">
                            <Lock className="h-4 w-4 text-warning-600" />
                            <AlertDescription className="text-xs text-warning-800 dark:text-warning-300">
                              <strong>Awaiting Gate Clearance.</strong> {gateData?.gates?.filter(g => g.status === 'FAILED').map(g => g.message).join('; ') || 'One or more statutory gates have not passed. Review Statutory Gates tab.'}
                            </AlertDescription>
                          </Alert>
                        );
                      }
                      
                      if (state === EMPLOYMENT_STATES.HQ_SCREENING) {
                        return (
                          <Alert className="border-info-300 bg-info-50/60 dark:border-info-800 dark:bg-info-950/30">
                            <ShieldCheck className="h-4 w-4 text-info-600" />
                            <AlertDescription className="text-xs text-info-800 dark:text-info-300">
                              <strong>HQ Screening Stage.</strong> Medical board, police verification, and director sanctions pending. Gates evaluated at this stage: 5, 9, 10.
                            </AlertDescription>
                          </Alert>
                        );
                      }
                      
                      if (state === EMPLOYMENT_STATES.AREA_VERIFICATION) {
                        return (
                          <Alert className="border-info-300 bg-info-50/60 dark:border-info-800 dark:bg-info-950/30">
                            <ShieldCheck className="h-4 w-4 text-info-600" />
                            <AlertDescription className="text-xs text-info-800 dark:text-info-300">
                              <strong>Area Verification Stage.</strong> Area screening committee, land utilisation, and landowner affidavits under review. Gates evaluated at this stage: 8, 10.
                            </AlertDescription>
                          </Alert>
                        );
                      }
                      
                      if (['UNIT_VERIFICATION', 'PROPOSAL_DRAFTED', 'ACCEPTED', 'FORM_V_SUBMITTED'].includes(state)) {
                        return (
                          <Alert className="border-brand-300 bg-brand-50/60 dark:border-brand-800 dark:bg-brand-950/30">
                            <CheckCircle className="h-4 w-4 text-brand-600" />
                            <AlertDescription className="text-xs text-brand-800 dark:text-brand-300">
                              <strong>Verification in Progress.</strong> Currently at {STATE_CONFIG[state]?.label || state}. Gates 1-2 active; gates 3-10 evaluated at later stages.
                            </AlertDescription>
                          </Alert>
                        );
                      }
                      
                      // Default fallback
                      return (
                        <Alert className="border-muted-300 bg-muted-50/60 dark:border-muted-800 dark:bg-muted-950/30">
                          <Info className="h-4 w-4 text-muted-600" />
                          <AlertDescription className="text-xs text-muted-800 dark:text-muted-300">
                            <strong>Workflow Stage:</strong> {STATE_CONFIG[state]?.label || state}
                          </AlertDescription>
                        </Alert>
                      );
                    })()}

                    {/* Appoint Nominee Guarded Dialog */}
                    <Dialog open={appointDialogOpen} onOpenChange={setAppointDialogOpen}>
                      <DialogTrigger asChild>
                        <Button
                          className="w-full bg-success-600 hover:bg-success-700 text-white gap-2 font-semibold shadow-xs"
                          disabled={!gateData?.can_appoint || appointMutation.isPending}
                        >
                          {appointMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Award className="h-4 w-4" />
                          )}
                          {t('appoint_nominee_button', 'Appoint Nominee & Allocate Serial')}
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="sm:max-w-[440px]">
                        <DialogHeader>
                          <DialogTitle className="flex items-center gap-2">
                            <Award className="h-5 w-5 text-success-600" />
                            {t('confirm_appointment_title', 'Confirm Statutory Appointment')}
                          </DialogTitle>
                          <DialogDescription className="text-xs">
                            This action is atomic and irreversible. It row-locks the project quota, writes to the permanent entitlement ledger, and allocates a permanent employee serial code.
                          </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-3 py-3 text-xs">
                          <div className="space-y-1">
                            <Label className="text-xs">{t('post_title_label', 'Designation / Post Title')}</Label>
                            <Input
                              value={postTitle}
                              onChange={(e) => setPostTitle(e.target.value)}
                              placeholder="e.g. Cat-I Mining Sirdar"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs">{t('unit_cd_label', 'Colliery Unit Code')}</Label>
                            <Input
                              value={unitCd}
                              onChange={(e) => setUnitCd(e.target.value)}
                              placeholder="e.g. UNIT-01"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs">{t('joining_date_label', 'Joining Date (YYYY-MM-DD)')}</Label>
                            <Input
                              type="date"
                              value={joiningDate}
                              onChange={(e) => setJoiningDate(e.target.value)}
                            />
                          </div>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0">
                          <Button variant="outline" size="sm" onClick={() => setAppointDialogOpen(false)}>
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="bg-success-600 hover:bg-success-700 text-white font-semibold"
                            onClick={() => appointMutation.mutate()}
                            disabled={appointMutation.isPending}
                          >
                            {appointMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : null}
                            Confirm &amp; Allocate
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </>
                )}
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* Document Workspace Modal for Statutory Forms */}
      {selected && (
        <DocumentWorkspaceModal
          isOpen={docWorkspaceOpen}
          onOpenChange={(open) => {
            setDocWorkspaceOpen(open)
            if (!open) {
              qc.invalidateQueries({ queryKey: ['checklist'] })
              qc.invalidateQueries({ queryKey: ['employment'] })
              qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
            }
          }}
          templateCode={selectedDocTemplate}
          businessId={selected.id}
        />
      )}
    </div>
  )
}
