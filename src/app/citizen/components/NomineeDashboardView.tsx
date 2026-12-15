'use client'

import React, { useState } from 'react'
import dynamic from 'next/dynamic'
import {
  Briefcase,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Download,
  UploadCloud,
  Users,
  MapPin,
  Building2,
  Phone,
  Calendar,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Check,
  Sparkles,
  Eye,
  CheckSquare,
  Stethoscope,
  Award,
  FileCheck2,
  Loader2,
  Info,
  Lock,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { citizenConfig } from '@/core/config/citizen.config'
import { employmentConfig } from '@/core/config/employment.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { formatDate, formatNumber } from '@/lib/utils/formatters'
import { parseTimestamp } from '@/shared/utils/epoch'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

const NomineeApplicationWizardView = dynamic(
  () => import('./NomineeApplicationWizardView').then((m) => m.NomineeApplicationWizardView),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    ),
  }
)

const NomineeDocumentCenterModal = dynamic(
  () => import('./NomineeDocumentCenterModal').then((m) => m.NomineeDocumentCenterModal),
  { ssr: false }
)

export interface NomineeDashboardViewProps {
  citizen: {
    id: string
    full_name: string
    pan_last4?: string | null
    pan_number?: string | null
    pan_hash?: string | null
    kyc_status?: string | null
  }
  nomineePools: any[]
  employmentApplications: any[]
  onOpenFormIClaim?: () => void
  onRefresh?: () => void
}

function isPoolFormAComplete(pool: any): boolean {
  if (!pool) return false
  const contribs = Array.isArray(pool.contributions) ? pool.contributions : []
  const activeContribs = contribs.filter(
    (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
  )
  if (activeContribs.length > 0) {
    return activeContribs.every((c: any) => Boolean(c.signed_form_a_doc_id))
  }
  if (typeof pool.all_form_a_uploaded === 'boolean') {
    return pool.all_form_a_uploaded
  }
  return Boolean(pool.signed_form_a_doc_id)
}

interface ContributionFormAListProps {
  pool: any
  contributions: any[]
  isLocked: boolean
  onUploadClick: (contributionId: string | null) => void
}

function ContributionFormAList({
  pool,
  contributions,
  isLocked,
  onUploadClick,
}: ContributionFormAListProps) {
  const rows =
    contributions.length > 0
      ? contributions
      : [
          {
            id: null,
            landowner_name: pool?.landowner_name || 'Landowner / PAF Head',
            share_acres: Number(pool?.pooled_acreage ?? 0),
            plot_no: null,
            khatian_no: null,
            mouza: null,
            signed_form_a_doc_id: pool?.signed_form_a_doc_id || null,
          },
        ]

  return (
    <div className="space-y-2">
      {rows.map((c: any, idx: number) => {
        const hasSigned = Boolean(c.signed_form_a_doc_id)
        const metaParts = [
          c.plot_no ? `Plot: ${c.plot_no}` : null,
          c.khatian_no ? `Kh: ${c.khatian_no}` : null,
          c.mouza ? `${c.mouza}` : null,
          `${Number(c.share_acres ?? 0).toFixed(4)} Acres`,
        ].filter(Boolean)
        const downloadHref = c.id
          ? `/api/claims/nomination-form-a/download?pool_id=${encodeURIComponent(pool?.pool_id || pool?.id || '')}&contribution_id=${encodeURIComponent(c.id)}&format=pdf`
          : `/api/claims/nomination-form-a/download?pool_id=${encodeURIComponent(pool?.pool_id || pool?.id || '')}&format=pdf`

        return (
          <div
            key={c.id || `pool-fallback-${idx}`}
            className={cn(
              'flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs',
              hasSigned
                ? 'border-success-200 bg-success-50/50 dark:border-success-900/50 dark:bg-success-950/20'
                : 'border-warning-200 bg-warning-50/50 dark:border-warning-900/50 dark:bg-warning-950/20'
            )}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-foreground truncate">
                  {c.landowner_name || pool?.landowner_name || `Landowner ${idx + 1}`}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[11px] px-1.5 py-0 font-semibold',
                    hasSigned
                      ? 'border-success-300 bg-success-50 text-success-700 dark:border-success-800 dark:text-success-300'
                      : 'border-warning-300 bg-warning-50 text-warning-700 dark:border-warning-800 dark:text-warning-300'
                  )}
                >
                  {hasSigned ? 'Signed Form-A Attached' : 'Form-A Pending'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {metaParts.join(' · ')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {pool?.pool_id && (
                <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs gap-1">
                  <a href={downloadHref} target="_blank" rel="noopener noreferrer">
                    <Download className="h-3.5 w-3.5 text-brand" />
                    Form-A PDF
                  </a>
                </Button>
              )}

              {hasSigned && (
                <Button asChild size="sm" variant="outline" className="h-7 px-2.5 text-xs gap-1">
                  <a
                    href={`/api/files/${encodeURIComponent(c.signed_form_a_doc_id)}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </a>
                </Button>
              )}

              {isLocked ? (
                <Badge
                  variant="outline"
                  className="h-7 px-2.5 text-xs gap-1 border-border bg-muted/40 text-muted-foreground font-medium"
                >
                  <Lock className="h-3 w-3" />
                  Locked
                </Badge>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant={hasSigned ? 'outline' : 'brand'}
                  onClick={() => onUploadClick(c.id ?? null)}
                  className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {hasSigned ? 'Replace' : 'Upload Signed Copy'}
                </Button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function NomineeDashboardView({
  citizen,
  nomineePools,
  employmentApplications,
  onOpenFormIClaim,
  onRefresh,
}: NomineeDashboardViewProps) {
  const t = useAppTranslation('citizen')
  const [selectedPoolIndex, setSelectedPoolIndex] = useState(0)

  // Modals
  const [formAUploadOpen, setFormAUploadOpen] = useState(false)
  const [selectedContributionId, setSelectedContributionId] = useState<string | null>(null)
  const [isApplicationWizardOpen, setIsApplicationWizardOpen] = useState(false)
  const [isDocumentCenterOpen, setIsDocumentCenterOpen] = useState(false)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [witness1Name, setWitness1Name] = useState('')
  const [witness1Contact, setWitness1Contact] = useState('')
  const [witness2Name, setWitness2Name] = useState('')
  const [witness2Contact, setWitness2Contact] = useState('')
  const [isUploading, setIsUploading] = useState(false)

  // Checklist modal
  const [checklistOpen, setChecklistOpen] = useState(false)
  const [medicalSlipOpen, setMedicalSlipOpen] = useState(false)
  const [submittedApp, setSubmittedApp] = useState<any | null>(null)

  const openFormAUploadModal = (contributionId?: string | null) => {
    setSelectedContributionId(contributionId ?? null)
    setUploadFile(null)
    setFormAUploadOpen(true)
  }

  // Pick active pool
  const activePool = nomineePools[selectedPoolIndex] || nomineePools[0] || null
  const activeApp =
    employmentApplications.find(
      (a) => a.pool_id === activePool?.pool_id || a.nominee_pan_hash === activePool?.nominee_pan_hash
    ) ||
    employmentApplications[0] ||
    null

  const effectiveAppState: string | null =
    activeApp?.state || activePool?.applications?.[0]?.state || submittedApp?.state || null

  // Candidate identity check (Mandatory Nominee Persona Separation)
  const isCandidate =
    activePool?.role_in_pool === 'NOMINEE' ||
    (Boolean(citizen.pan_last4) &&
      Boolean(activePool?.nominee_pan_last4) &&
      citizen.pan_last4?.trim().toUpperCase() === activePool.nominee_pan_last4?.trim().toUpperCase()) ||
    (Boolean(citizen.pan_hash) &&
      Boolean(activePool?.nominee_pan_hash) &&
      citizen.pan_hash?.toLowerCase() === activePool.nominee_pan_hash?.toLowerCase()) ||
    (Boolean(citizen.full_name) &&
      Boolean(activePool?.nominee_name) &&
      citizen.full_name.trim().toLowerCase() === activePool.nominee_name.trim().toLowerCase())

  const hasSubmittedApp = Boolean(
    (activeApp?.application_code && activeApp?.state && activeApp.state !== employmentConfig.appStates.POOLING) ||
    activePool?.has_application ||
    (activePool?.applications &&
      activePool.applications.length > 0 &&
      activePool.applications[0].state !== employmentConfig.appStates.POOLING) ||
    submittedApp?.application_id ||
    submittedApp?.application_code
  )

  const activePoolContributions = (Array.isArray(activePool?.contributions) ? activePool.contributions : []).filter(
    (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
  )
  const activeContribSignedCount = activePoolContributions.filter((c: any) =>
    Boolean(c.signed_form_a_doc_id)
  ).length
  const allActiveContribsFormAUploaded =
    activePoolContributions.length > 0
      ? activePoolContributions.every((c: any) => Boolean(c.signed_form_a_doc_id))
      : Boolean(activePool?.all_form_a_uploaded ?? activePool?.signed_form_a_doc_id)

  const pendingFormAPools = nomineePools.filter(
    (p) =>
      p.role_in_pool === 'NOMINEE' &&
      !isPoolFormAComplete(p) &&
      !(
        (p.applications &&
          p.applications.length > 0 &&
          p.applications[0].state !== employmentConfig.appStates.POOLING) ||
        p.has_application
      )
  )
  const allFormAUploaded = pendingFormAPools.length === 0

  const pooledAcreage = Number(activePool?.pooled_acreage ?? activeApp?.pooled_acreage ?? 0)
  const minRequiredAcreage = employmentConfig.minPoolAcreage
  const thresholdMet = pooledAcreage >= minRequiredAcreage || activePool?.threshold_met
  const acreagePercent = Math.min(100, Math.round((pooledAcreage / minRequiredAcreage) * 100))

  // Determine application state
  const appState =
    effectiveAppState ||
    (thresholdMet ? employmentConfig.appStates.THRESHOLD_MET : employmentConfig.appStates.POOLING)
  const isAppointed = appState === employmentConfig.appStates.APPOINTED
  const isRejected = appState === employmentConfig.appStates.REJECTED
  const unlockedFormAStates: readonly string[] = [
    employmentConfig.appStates.POOLING,
    employmentConfig.appStates.THRESHOLD_MET,
    employmentConfig.appStates.REJECTED,
  ]
  const isFormALocked = Boolean(
    (hasSubmittedApp && effectiveAppState !== employmentConfig.appStates.REJECTED) ||
    (effectiveAppState && !unlockedFormAStates.includes(effectiveAppState))
  )

  const selectedContribution = selectedContributionId
    ? activePoolContributions.find((c: any) => c.id === selectedContributionId) || null
    : activePoolContributions.length === 1
      ? activePoolContributions[0]
      : null

  // Map progress steps
  // 1: Nominated -> 2: Scrutiny Passed -> 3: Medical Board -> 4: Form-C Sanctioned -> 5: Appointed
  const getStepStatus = (stepIndex: number): 'completed' | 'current' | 'upcoming' | 'rejected' => {
    const scrutinyActiveStates: readonly string[] = [
      employmentConfig.appStates.SIGNED_COPY_PENDING,
      employmentConfig.appStates.FORM_V_SUBMITTED,
      employmentConfig.appStates.ACCEPTED,
      employmentConfig.appStates.UNIT_VERIFICATION,
      employmentConfig.appStates.PROPOSAL_DRAFTED,
      employmentConfig.appStates.AREA_VERIFICATION,
    ]
    const scrutinyCompletedStates: readonly string[] = [
      employmentConfig.appStates.HQ_SCREENING,
      employmentConfig.appStates.WEBSITE_PUBLICATION,
      employmentConfig.appStates.APPOINTED,
    ]

    switch (stepIndex) {
      case 1: // Nominated
        return thresholdMet || hasSubmittedApp ? 'completed' : 'current'
      case 2: // Scrutiny Passed
        if (isRejected) return 'rejected'
        if (scrutinyCompletedStates.includes(appState)) return 'completed'
        if (scrutinyActiveStates.includes(appState) || thresholdMet) return 'current'
        return 'upcoming'
      case 3: // Medical Board
        if (
          ([
            employmentConfig.appStates.WEBSITE_PUBLICATION,
            employmentConfig.appStates.APPOINTED,
          ] as readonly string[]).includes(appState)
        ) {
          return 'completed'
        }
        if (appState === employmentConfig.appStates.HQ_SCREENING) return 'current'
        return 'upcoming'
      case 4: // Form-C Sanctioned
        if (isAppointed) return 'completed'
        if (appState === employmentConfig.appStates.WEBSITE_PUBLICATION) return 'current'
        return 'upcoming'
      case 5: // Appointed
        if (isAppointed) return 'completed'
        return 'upcoming'
      default:
        return 'upcoming'
    }
  }

  // Upload physically signed Form-A handler
  const handleUploadSignedFormA = async () => {
    if (isFormALocked) {
      toast.error(t('nominee.form_a_locked_after_acceptance', 'Signed Form-A is locked after application submission.'))
      return
    }
    if (!uploadFile) {
      toast.error(t('nominee.select_form_a'))
      return
    }
    if (!activePool?.pool_id) {
      toast.error(t('nominee.no_active_pool'))
      return
    }

    const targetContributionId =
      selectedContributionId || (activePoolContributions.length === 1 ? activePoolContributions[0].id : null)

    if (activePoolContributions.length > 1 && !targetContributionId) {
      toast.error('Please select the landowner contribution for this Form-A deed')
      return
    }

    setIsUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', uploadFile)
      formData.append('module', MODULE_CODES.EMPLOYMENT_APP)
      formData.append(
        'entity_type',
        targetContributionId
          ? CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION
          : CHECKABLE_ENTITY_TYPES.NOMINEE_POOL
      )
      formData.append('entity_id', targetContributionId || activePool.pool_id)

      const uploadRes = await fetch('/api/files/upload', {
        method: 'POST',
        body: formData,
      })
      const uploadData = await uploadRes.json()
      if (!uploadRes.ok || !uploadData.file_id) {
        throw new Error(uploadData.error || t('nominee.upload_failed'))
      }

      const patchRes = await fetch('/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: activePool.pool_id,
          contribution_id: targetContributionId || undefined,
          signed_form_a_doc_id: uploadData.file_id,
          witness_1_name: witness1Name.trim() || undefined,
          witness_1_contact: witness1Contact.trim() || undefined,
          witness_2_name: witness2Name.trim() || undefined,
          witness_2_contact: witness2Contact.trim() || undefined,
        }),
      })

      if (!patchRes.ok) {
        const patchData = await patchRes.json().catch(() => ({}))
        throw new Error(patchData.error || t('nominee.link_failed'))
      }

      toast.success(t('nominee.form_a_attached'))
      setFormAUploadOpen(false)
      setSelectedContributionId(null)
      setUploadFile(null)
      onRefresh?.()
    } catch (err: any) {
      toast.error(err.message || t('nominee.submission_failed'))
    } finally {
      setIsUploading(false)
    }
  }

  if (isApplicationWizardOpen) {
    return (
      <div className="mx-auto max-w-7xl w-full px-4 py-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsApplicationWizardOpen(false)}
            className="gap-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> {t('nominee.back_to_dashboard')}
          </Button>

          <Badge variant="outline" className="text-xs border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft">
            {t('nominee.employment_wizard')}
          </Badge>
        </div>

        <NomineeApplicationWizardView
          poolId={activePool?.pool_id || activePool?.id}
          citizen={citizen}
          signedFormADocId={activePool?.signed_form_a_doc_id || null}
          onBack={() => setIsApplicationWizardOpen(false)}
          onSuccess={(app) => {
            setIsApplicationWizardOpen(false)
            if (app) {
              setSubmittedApp(app)
            }
            onRefresh?.()
            if (app?.application_id || app?.application_code) {
              setIsDocumentCenterOpen(true)
            }
          }}
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Multiple Pools Switcher (if citizen nominated in multiple projects) */}
      {nomineePools.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-muted-foreground shrink-0">
            {t('nominee.select_nomination')}
          </span>
          {nomineePools.map((p, idx) => (
            <button
              key={p.pool_id || idx}
              onClick={() => setSelectedPoolIndex(idx)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer shrink-0',
                selectedPoolIndex === idx
                  ? 'border-brand-600 bg-brand-soft text-brand-foreground-strong font-bold dark:bg-brand-foreground-strong/60 dark:text-brand-soft dark:border-brand-500'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted'
              )}
            >
              {p.project_name || p.proj_cd} ({p.pooled_acreage?.toFixed(2) || '0.00'} Acres)
            </button>
          ))}
        </div>
      )}

      {/* ─── MULTI-POOL FORM-A PENDING ALERTS ─── */}
      {isCandidate && pendingFormAPools.length > 0 && (
        <div className="rounded-2xl border border-warning-300 bg-warning-50/80 p-4 shadow-xs dark:border-warning-900/60 dark:bg-warning-950/30 space-y-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-warning-600 shrink-0" />
            <h3 className="text-sm font-bold text-warning-950 dark:text-warning-200">
              {t('nominee.form_a_pending')}
            </h3>
            <Badge variant="outline" className="border-warning-400 text-warning-800 dark:border-warning-700 dark:text-warning-300 text-xs ml-auto">
              {pendingFormAPools.length} Pool(s) Pending
            </Badge>
          </div>
          <div className="space-y-1.5 text-xs">
            {pendingFormAPools.map((p, i) => (
                <div key={p.pool_id || i} className="flex items-center justify-between rounded-lg bg-warning-100/60 dark:bg-warning-900/30 px-3 py-1.5">
                  <span className="font-medium text-warning-900 dark:text-warning-200">
                    {p.project_name || p.proj_cd} — {Number(p.pooled_acreage || 0).toFixed(2)} Acres
                  </span>
                  <button
                    onClick={() => {
                      const idx = nomineePools.findIndex((np) => np.pool_id === p.pool_id)
                      if (idx >= 0) setSelectedPoolIndex(idx)
                      const poolContribs = (Array.isArray(p.contributions) ? p.contributions : []).filter(
                        (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
                      )
                      const firstMissing = poolContribs.find((c: any) => !c.signed_form_a_doc_id)
                      openFormAUploadModal(firstMissing?.id ?? poolContribs[0]?.id ?? null)
                    }}
                    className="text-xs font-semibold text-warning-700 hover:text-warning-900 dark:text-warning-300 underline underline-offset-2 cursor-pointer"
                  >
                    {t('nominee.upload_now')}
                  </button>
                </div>
              ))
            }
          </div>
          <p className="text-xs text-warning-800/80 dark:text-warning-300/80">
            {t('nominee.form_a_required')}
          </p>
        </div>
      )}

      {/* ─── 1. CANDIDATE HERO CARD ─── */}
      <div className="relative overflow-hidden rounded-2xl border border-brand-soft-ring/80 bg-gradient-to-br from-brand-soft/70 via-card to-card p-6 shadow-xs dark:border-brand-foreground-strong/50 dark:from-brand-foreground-strong/20">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft/10 px-3 py-1 text-xs font-semibold text-brand-soft-foreground dark:text-brand-soft">
                <Briefcase className="h-3.5 w-3.5" />
                {t('nominee.employment_candidate')}
              </span>
              <Badge
                variant="outline"
                className={cn(
                  'text-xs font-semibold',
                  isAppointed
                    ? 'border-success-400 bg-success-50 text-success-800 dark:bg-success-950/60 dark:text-success-300'
                    : thresholdMet
                    ? 'border-info-400 bg-info-50 text-info-800 dark:bg-info-950/60 dark:text-info-300'
                    : 'border-warning-400 bg-warning-50 text-warning-800 dark:bg-warning-950/60 dark:text-warning-300'
                )}
              >
                {isAppointed
                  ? t('nominee.appointment_cleared')
                  : thresholdMet
                  ? t('nominee.threshold_cleared', { pooled: pooledAcreage.toFixed(2), required: minRequiredAcreage.toFixed(2) })
                  : t('nominee.pooling_in_progress', { pooled: pooledAcreage.toFixed(2), required: minRequiredAcreage.toFixed(2) })}
              </Badge>
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {activePool?.nominee_name || citizen.full_name}
              </h1>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                Nominated for permanent employment under Coal India R&amp;R Policy 2012 by Landowner{' '}
                <span className="font-semibold text-foreground">
                  {activePool?.landowner_name || activeApp?.landowner_name || 'Landowner / PAF Head'}
                </span>
                {activePool?.relationship_with_landloser && (
                  <span> ({activePool.relationship_with_landloser})</span>
                )}
                .
              </p>
            </div>

            {/* Metadata Pills */}
            <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
              <div className="rounded-xl border border-border/80 bg-background/80 p-2.5 backdrop-blur-xs">
                <p className="text-xs text-muted-foreground">{t('nominee.colliery_project')}</p>
                <p className="font-semibold text-foreground truncate text-xs sm:text-sm">
                  {activePool?.project_name || activePool?.proj_cd || activeApp?.proj_cd || t('common.not_specified')}
                </p>
              </div>

              <div className="rounded-xl border border-border/80 bg-background/80 p-2.5 backdrop-blur-xs">
                <p className="text-xs text-muted-foreground">{t('nominee.pooled_land')}</p>
                <p className="font-bold text-foreground text-xs sm:text-sm">
                  {pooledAcreage.toFixed(4)} Acres
                </p>
              </div>

              <div className="rounded-xl border border-border/80 bg-background/80 p-2.5 backdrop-blur-xs">
                <p className="text-xs text-muted-foreground">{t('nominee.application_code')}</p>
                <p className="font-mono font-semibold text-foreground truncate text-xs sm:text-sm">
                  {activeApp?.application_code || (thresholdMet ? t('nominee.in_scrutiny') : t('nominee.pooling_stage'))}
                </p>
              </div>

              <div className="rounded-xl border border-border/80 bg-background/80 p-2.5 backdrop-blur-xs">
                <p className="text-xs text-muted-foreground">{t('nominee.job_serial')}</p>
                <p className="font-mono font-bold text-xs sm:text-sm truncate">
                  {activeApp?.job_serial_code ? (
                    <span className="text-success-700 dark:text-success-300 flex items-center gap-1">
                      <Lock className="h-3 w-3 shrink-0" /> {activeApp.job_serial_code}
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">{t('nominee.pending_sanction')}</span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Acreage Meter Gauge */}
          <div className="w-full max-w-xs shrink-0 rounded-xl border border-brand-soft bg-background/90 p-4 shadow-2xs dark:border-brand-foreground-strong/60">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-muted-foreground">{t('nominee.statutory_acreage')}</span>
              <span className="font-bold text-brand-soft-foreground dark:text-brand-soft">
                {acreagePercent}%
              </span>
            </div>
            <Progress value={acreagePercent} className="h-2.5 bg-brand-soft dark:bg-brand-foreground-strong" />
            <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('nominee.required_acres', { value: minRequiredAcreage.toFixed(2) })}</span>
              <span className={cn('font-semibold', thresholdMet ? 'text-success-600' : 'text-warning-600')}>
                {thresholdMet ? t('nominee.requirement_met') : t('nominee.acres_remaining', { value: (minRequiredAcreage - pooledAcreage).toFixed(2) })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 1.4 NOMINEE LANDOWNER CLAIM ACTION BANNER ─── */}
      {onOpenFormIClaim && (
        <div className="rounded-2xl border border-success-200/90 bg-gradient-to-r from-success-soft/80 via-card to-card p-4 shadow-2xs dark:border-success-900/50 dark:from-success-soft/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="rounded-xl bg-success-100 p-2.5 text-success-700 dark:bg-success-900/40 dark:text-success-300 shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-foreground">
                {t('nominee.land_ownership_question')}
              </h3>
              <p className="text-xs sm:text-xs text-muted-foreground mt-0.5">
                {t('nominee.land_ownership_desc')}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={onOpenFormIClaim}
            className="h-9 px-4 text-xs font-semibold bg-success-600 hover:bg-success-700 text-white shadow-xs shrink-0 cursor-pointer"
          >
            {t('nominee.file_form_i_claim')}
          </Button>
        </div>
      )}

      {/* ─── 1.5 CANDIDATE PERSONA / APPLICATION ACTION BANNER ─── */}
      {thresholdMet && !isCandidate && (
        <div className="rounded-2xl border border-warning-300 bg-warning-50/80 p-5 shadow-xs dark:border-warning-900/60 dark:bg-warning-950/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-warning-100 p-2.5 text-warning-700 dark:bg-warning-900/50 dark:text-warning-300 shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-warning-950 dark:text-warning-200">
                  {t('nominee.persona_action_required')}
                </h3>
                <p className="text-xs text-warning-900 dark:text-warning-300 leading-relaxed">
                  {t('nominee.persona_action_desc', { name: activePool?.nominee_name || 'Nominee Candidate' })}
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="text-xs shrink-0 self-start sm:self-auto border-warning-400 text-warning-800 dark:border-warning-700 dark:text-warning-300 font-semibold"
            >
              {t('nominee.candidate_login_required')}
            </Badge>
          </div>
        </div>
      )}

      {thresholdMet && isCandidate && !hasSubmittedApp && (
        <div
          className={cn(
            'rounded-2xl border p-5 shadow-xs space-y-4',
            allActiveContribsFormAUploaded && allFormAUploaded
              ? 'border-success-300 bg-gradient-to-r from-success-soft via-info-soft to-card dark:border-success-800 dark:from-success-soft dark:via-info-soft'
              : 'border-warning-300 bg-warning-50/80 dark:border-warning-900/60 dark:bg-warning-950/30'
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'rounded-xl p-2.5 shrink-0',
                  allActiveContribsFormAUploaded && allFormAUploaded
                    ? 'bg-success-100 text-success-700 dark:bg-success-900/40 dark:text-success-300'
                    : 'bg-warning-100 text-warning-700 dark:bg-warning-900/50 dark:text-warning-300'
                )}
              >
                {allActiveContribsFormAUploaded && allFormAUploaded ? (
                  <Sparkles className="h-5 w-5" />
                ) : !allActiveContribsFormAUploaded ? (
                  <AlertCircle className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className={cn(
                      'text-sm font-bold',
                      allActiveContribsFormAUploaded && allFormAUploaded
                        ? 'text-success-950 dark:text-success-200'
                        : 'text-warning-950 dark:text-warning-200'
                    )}
                  >
                    {allActiveContribsFormAUploaded && allFormAUploaded
                      ? t('nominee.threshold_met')
                      : !allActiveContribsFormAUploaded
                      ? t('nominee.form_a_required_title')
                      : t('nominee.all_pools_require_form_a')}
                  </h3>
                  {allActiveContribsFormAUploaded && allFormAUploaded ? (
                    <Badge className="bg-success-600 text-white text-xs">{t('nominee.ready_to_apply')}</Badge>
                  ) : !allActiveContribsFormAUploaded ? (
                    <Badge
                      variant="outline"
                      className="border-warning-400 text-warning-800 dark:border-warning-700 dark:text-warning-300 text-xs"
                    >
                      {activeContribSignedCount} / {activePoolContributions.length || 1} Signed
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-warning-400 text-warning-800 dark:border-warning-700 dark:text-warning-300 text-xs"
                    >
                      {pendingFormAPools.length} {t('nominee.pending')}
                    </Badge>
                  )}
                </div>
                <p
                  className={cn(
                    'text-xs leading-relaxed',
                    allActiveContribsFormAUploaded && allFormAUploaded
                      ? 'text-success-900 dark:text-success-300'
                      : 'text-warning-900 dark:text-warning-300'
                  )}
                >
                  {allActiveContribsFormAUploaded && allFormAUploaded
                    ? 'All contributing landowner Form-A deeds are attached. You are eligible to submit your Employment Application (Form-V & Form-VI) under Coal India R&R Policy 2012 norms.'
                    : !allActiveContribsFormAUploaded
                    ? t('nominee.form_a_first_desc')
                    : t('nominee.all_pools_desc', { count: pendingFormAPools.length })}
                </p>
              </div>
            </div>

            {allActiveContribsFormAUploaded && allFormAUploaded ? (
              <Button
                onClick={() => setIsApplicationWizardOpen(true)}
                variant="success"
                size="sm"
                className="shrink-0 gap-1.5 cursor-pointer"
              >
                {t('nominee.start_application', { forms: 'Form-V & VI' })}
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                disabled
                variant="warning"
                size="sm"
                className="cursor-not-allowed shrink-0 gap-1.5"
              >
                <Lock className="h-4 w-4" />
                {t('nominee.start_application', { forms: 'Form-V & VI' })}
              </Button>
            )}
          </div>

          <div className="space-y-2 border-t border-border/50 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                Per-Landowner Form-A Checklist ({activeContribSignedCount}/{activePoolContributions.length || 1} Signed)
              </span>
              <span className="text-muted-foreground">BR-56 Statutory Prerequisite</span>
            </div>
            <ContributionFormAList
              pool={activePool}
              contributions={activePoolContributions}
              isLocked={false}
              onUploadClick={(contribId) => openFormAUploadModal(contribId)}
            />
          </div>
        </div>
      )}

      {hasSubmittedApp && (
        <div className="rounded-2xl border border-brand-soft bg-brand-soft/60 p-5 shadow-xs dark:border-brand-foreground-strong/50 dark:bg-brand-foreground-strong/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-brand-soft p-2.5 text-brand-soft-foreground dark:bg-brand-foreground-strong/40 dark:text-brand-soft shrink-0">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-foreground">
                    {t('nominee.application_submitted', { code: activeApp?.application_code || activePool?.applications?.[0]?.application_code || 'EMP/APP/001' })}
                  </h3>
                  <Badge
                    variant="outline"
                    className="border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft text-xs"
                  >
                    {appState === employmentConfig.appStates.SIGNED_COPY_PENDING
                      ? t('nominee.signed_copies_pending', 'Signed Copies Pending')
                      : activeApp?.state || activePool?.applications?.[0]?.state || t('common.submitted', 'Submitted')}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {(() => {
                    const submittedMs = parseTimestamp(activeApp?.entry_ts)
                    const formattedDate = submittedMs !== null ? formatDate(submittedMs) : '—'
                    return t('nominee.submitted_on', { date: formattedDate })
                  })()}. {t('nominee.verification_underway')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                onClick={() => setIsDocumentCenterOpen(true)}
                className="border-brand-soft-ring text-brand-soft-foreground hover:bg-brand-soft dark:hover:bg-brand-foreground-strong/50 text-xs h-9 gap-1.5"
              >
                <FileText className="h-4 w-4" />
                Document Center (Form-V / VI)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 2. STATUTORY APPLICATION PROGRESS TRACKER ─── */}
      <div className="rounded-2xl border border-border/70 bg-card p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-brand" />
              {t('nominee.statutory_progress_tracker')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t('nominee.progress_tracker_desc')}
            </p>
          </div>
          <Badge variant="outline" className="text-xs self-start sm:self-auto border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft">
            Standard Operating Procedure (SOP §4.2)
          </Badge>
        </div>

        {/* 5-Step Stepper */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2">
          {[
            {
              step: 1,
              title: t('nominee.step1_title'),
              subtitle: t('nominee.step1_subtitle'),
              desc: t('nominee.step1_desc'),
            },
            {
              step: 2,
              title: t('nominee.step2_title'),
              subtitle:
                appState === employmentConfig.appStates.SIGNED_COPY_PENDING
                  ? t('nominee.signed_copies_pending', 'Signed Copies Pending')
                  : t('nominee.step2_subtitle'),
              desc: t('nominee.step2_desc'),
            },
            {
              step: 3,
              title: t('nominee.step3_title'),
              subtitle: t('nominee.step3_subtitle'),
              desc: t('nominee.step3_desc'),
            },
            {
              step: 4,
              title: t('nominee.step4_title'),
              subtitle: t('nominee.step4_subtitle'),
              desc: t('nominee.step4_desc'),
            },
            {
              step: 5,
              title: t('nominee.step5_title'),
              subtitle: t('nominee.step5_subtitle'),
              desc: t('nominee.step5_desc'),
            },
          ].map((s) => {
            const status = getStepStatus(s.step)
            return (
              <div
                key={s.step}
                className={cn(
                  'relative rounded-xl border p-3.5 transition-all flex flex-col justify-between space-y-2',
                  status === 'completed'
                    ? 'border-success-300 bg-success-50/50 dark:border-success-900/60 dark:bg-success-950/20'
                    : status === 'rejected'
                    ? 'border-red-300 bg-red-50/50 dark:border-red-900/60 dark:bg-red-950/20'
                    : status === 'current'
                    ? 'border-brand-500 bg-brand-soft/60 shadow-xs dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/30'
                    : 'border-border/60 bg-muted/20 opacity-70'
                )}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={cn(
                      'flex h-9 w-7 items-center justify-center rounded-full text-xs font-bold',
                      status === 'completed'
                        ? 'bg-success-600 text-white'
                        : status === 'rejected'
                        ? 'bg-red-600 text-white'
                        : status === 'current'
                        ? 'bg-brand text-white animate-pulse'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {status === 'completed' ? (
                      <Check className="h-4 w-4" />
                    ) : status === 'rejected' ? (
                      <AlertCircle className="h-4 w-4" />
                    ) : (
                      s.step
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-xs px-1.5 py-0',
                      status === 'completed'
                        ? 'border-success-300 text-success-700 dark:border-success-800 dark:text-success-300'
                        : status === 'rejected'
                        ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300'
                        : status === 'current'
                        ? 'border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft font-bold'
                        : 'border-border text-muted-foreground'
                    )}
                  >
                    {status === 'completed'
                      ? t('common.cleared')
                      : status === 'rejected'
                      ? t('common.rejected', 'Rejected')
                      : status === 'current'
                      ? t('common.in_progress')
                      : t('common.pending')}
                  </Badge>
                </div>

                <div>
                  <h3 className="text-xs font-bold text-foreground">{s.title}</h3>
                  <p className="text-xs font-medium text-brand-soft-foreground dark:text-brand">{s.subtitle}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 leading-tight">
                    {s.desc}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ─── 3. CANDIDATE ACTION CARDS (4 Cards Grid) ─── */}
      {!hasSubmittedApp && isCandidate && (
        <div className="rounded-2xl border border-border/60 bg-muted/20 p-5 flex items-center gap-4">
          <div className="rounded-xl bg-muted p-3 shrink-0">
            <Lock className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t('nominee.sections_unlocked')}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('nominee.sections_unlocked_desc')}
            </p>
          </div>
        </div>
      )}
      {hasSubmittedApp && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* ACTION CARD 1: Form-A Physical Execution */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-soft p-2.5 text-brand-soft-foreground dark:bg-brand-foreground-strong/40 dark:text-brand-soft shrink-0">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      {t('nominee.form_a_physical_execution')}
                    </h3>
                    <Badge
                      variant="outline"
                      className="border-brand-soft-ring text-brand-soft-foreground bg-brand-soft dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/40 dark:text-brand-soft text-xs flex items-center gap-1 font-mono font-semibold"
                    >
                      <Sparkles className="h-3 w-3 text-brand" />
                      {t('nominee.docx_engine')}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('nominee.form_a_prefilled_desc')}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  'text-xs shrink-0 font-semibold',
                  allActiveContribsFormAUploaded
                    ? 'border-success-300 bg-success-50 text-success-700 dark:bg-success-950/60 dark:text-success-300'
                    : 'border-warning-300 bg-warning-50 text-warning-700 dark:bg-warning-950/60 dark:text-warning-300'
                )}
              >
                {activePoolContributions.length > 1
                  ? `${activeContribSignedCount}/${activePoolContributions.length} Signed`
                  : allActiveContribsFormAUploaded
                  ? t('nominee.signed_copy_attached')
                  : t('nominee.awaiting_physical_upload')}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Download the official pre-filled Form-A generated dynamically by DocxEngine (<code className="text-xs font-mono font-medium text-brand-soft-foreground dark:text-brand">Form-A-Template.docx</code>), print on legal paper, affix candidate and landowner
              wet-ink signatures along with two independent witnesses, and upload the signed copy for each contributing landowner.
            </p>

            {activePool && (
              <ContributionFormAList
                pool={activePool}
                contributions={activePoolContributions}
                isLocked={isFormALocked}
                onUploadClick={(contribId) => openFormAUploadModal(contribId)}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
            {activePool ? (
              <Button asChild variant="outline" size="sm" className="h-9 text-xs gap-1.5 cursor-pointer border-brand-soft-ring text-brand-soft-foreground hover:bg-brand-soft dark:border-brand-foreground-strong dark:text-brand-soft">
                <a
                  href={`/api/employment/documents/download-acknowledgment?application_id=${encodeURIComponent(activeApp?.application_id || activeApp?.id || '')}&pool_id=${encodeURIComponent(activePool?.pool_id || activeApp?.pool_id || '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText className="h-3.5 w-3.5 text-brand" /> Acknowledgment Slip (PDF)
                </a>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground italic">No nomination pool record linked</p>
            )}
          </div>
        </div>

        {/* ACTION CARD 2: Candidate Checklist */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-info-100 p-2.5 text-info-700 dark:bg-info-900/40 dark:text-info-300 shrink-0">
                  <CheckSquare className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    2. Candidate Statutory Checklist
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Mandatory statutory certificates required for ECL Colliery intake
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs border-info-300 text-info-700 dark:border-info-800 dark:text-info-300 shrink-0">
                4 Verification Gates
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Ensure your Age proof, Land Loser Affidavit, and Character certificates comply with
              ECL Human Resource statutory standards before the scrutiny deadline.
            </p>

            {(() => {
              const sd = (activeApp?.screening_data as any) || null
              const checks = [
                { label: '10th / Matriculation Certificate (DOB)', key: 'age_proof_verified' },
                { label: '₹100 Stamp Land Loser Affidavit', key: 'affidavit_verified' },
                { label: 'Police Character Verification', key: 'police_clearance_verified' },
                { label: 'Medical Fitness (Form-O)', key: 'medical_fitness_verified' },
              ]
              return (
                <div className="space-y-1.5 pt-1 text-xs">
                  {checks.map((c) => {
                    const val = sd?.[c.key]
                    return (
                      <div key={c.key} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1.5">
                        <span className="font-medium">{c.label}</span>
                        {val === true ? (
                          <span className="text-success-600 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                          </span>
                        ) : val === false ? (
                          <span className="text-red-600 font-semibold flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5" /> Rejected
                          </span>
                        ) : (
                          <span className="text-muted-foreground font-medium flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" /> Awaiting Review
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            <span className="text-xs text-muted-foreground">
              Review requirements &amp; guidelines
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setChecklistOpen(true)}
              className="h-9 text-xs gap-1.5 border-info-300 text-info-700 hover:bg-info-50 dark:hover:bg-info-950/40"
            >
              <Eye className="h-3.5 w-3.5" /> View Checklist Details
            </Button>
          </div>
        </div>

        {/* ACTION CARD 3: Medical Board Status */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-100 p-2.5 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 shrink-0">
                  <Stethoscope className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    3. Medical Board &amp; Fitness Status
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Coal Mines Regulations Medical Examination (Standard A-1)
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  'text-xs shrink-0',
                  ['WEBSITE_PUBLICATION', 'APPOINTED'].includes(appState)
                    ? 'border-success-300 bg-success-50 text-success-700 dark:bg-success-950/60 dark:text-success-300'
                    : 'border-brand-300 bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                )}
              >
                {['WEBSITE_PUBLICATION', 'APPOINTED'].includes(appState)
                  ? 'Fit Standard A-1'
                  : 'Board Schedule Scheduled'}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Candidates must undergo statutory initial medical examination at the designated Colliery
              Central Hospital (Sanctoria / Kalla) under Form-O of the Coal Mines Regulations.
            </p>

            <div className="rounded-xl border border-brand-200/60 bg-brand-50/40 p-3 dark:border-brand-900/50 dark:bg-brand-950/20 text-xs space-y-1">
              <div className="flex justify-between items-center text-muted-foreground">
                <span>Designated Hospital:</span>
                <span className="font-semibold text-foreground">ECL Central Hospital, Sanctoria</span>
              </div>
              <div className="flex justify-between items-center text-muted-foreground">
                <span>Standard Required:</span>
                <span className="font-semibold text-foreground">Category A-1 (Underground Fit)</span>
              </div>
              <div className="flex justify-between items-center text-muted-foreground">
                <span>Board Schedule:</span>
                <span className="font-semibold text-foreground">Tuesdays &amp; Thursdays (09:00 AM)</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            <span className="text-xs text-muted-foreground">
              Colliery Medical Call Slip
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMedicalSlipOpen(true)}
              className="h-9 text-xs gap-1.5 border-brand-300 text-brand-700 hover:bg-brand-50 dark:hover:bg-brand-950/40"
            >
              <FileText className="h-3.5 w-3.5" /> Medical Board Instructions
            </Button>
          </div>
        </div>

        {/* ACTION CARD 4: Appointment Order & Job Serial */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-success-100 p-2.5 text-success-700 dark:bg-success-900/40 dark:text-success-300 shrink-0">
                  <Award className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    4. Appointment Order &amp; Job Serial
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Official Appointment Sanction and Locked Entitlement Serial
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  'text-xs shrink-0',
                  isAppointed
                    ? 'border-success-400 bg-success-50 text-success-800 dark:bg-success-950/60 dark:text-success-300 font-bold'
                    : 'border-border text-muted-foreground'
                )}
              >
                {isAppointed ? 'Sanctioned & Issued' : 'Queue Position Active'}
              </Badge>
            </div>

            {isAppointed ? (
              <div className="rounded-xl border border-success-300 bg-success-50/60 p-3.5 dark:border-success-900 dark:bg-success-950/40 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Permanent Job Serial:</span>
                  <span className="font-mono text-sm font-bold text-success-800 dark:text-success-200">
                    {activeApp?.job_serial_code || `JOB/${activeApp?.proj_cd}/0001`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Cadre &amp; Designation:</span>
                  <span className="font-semibold text-foreground">Category-I General Mazdoor (UG)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Sanction Authority:</span>
                  <span className="font-semibold text-foreground">General Manager (P&amp;IR), ECL HQ</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Following 21-day transparent website publication with zero sustained objections and
                Chairman-cum-Managing Director (CMD) sanction, your permanent serial number and official
                appointment letter will be issued here.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            {isAppointed ? (
              <Button
                asChild
                size="sm"
                className="h-9 text-xs bg-success-600 hover:bg-success-700 text-white gap-1.5 w-full font-semibold"
              >
                <a
                  href={`/api/employment/documents/download-appointment-letter?application_id=${activeApp?.application_id || activeApp?.id || activePool?.pool_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Download className="h-3.5 w-3.5" /> Download Official Appointment Order (PDF)
                </a>
              </Button>
            ) : (
              <div className="flex items-center justify-between w-full text-xs text-muted-foreground">
                <span>Gate Status: Awaiting HQ Sanction</span>
                <span className="font-semibold text-foreground">SOP Step 5</span>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* ─── HELPLINE & STATUTORY FOOTER ─── */}
      <div className="rounded-xl border border-border/70 bg-muted/30 p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="font-bold text-foreground">
            {citizenConfig.company.nameEn} • Employment Assistance Cell
          </p>
          <p className="text-muted-foreground">
            For candidate support, call toll-free {citizenConfig.contact.tollFreeHelpline} ({citizenConfig.contact.helplineTiming})
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-md bg-background px-2.5 py-1 text-xs font-semibold text-foreground border">
            {citizenConfig.contact.landOfficePhone}
          </span>
          <span className="rounded-md bg-background px-2.5 py-1 text-xs font-semibold text-foreground border">
            {citizenConfig.contact.landOfficeEmail}
          </span>
        </div>
      </div>

      {/* ─── MODAL 1: Upload Physically Signed Form-A ─── */}
      <Dialog
        open={formAUploadOpen}
        onOpenChange={(open) => {
          setFormAUploadOpen(open)
          if (!open) {
            setSelectedContributionId(null)
            setUploadFile(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UploadCloud className="h-5 w-5 text-brand" />
              Upload Physically Signed Form-A
            </DialogTitle>
            <DialogDescription className="text-xs">
              Attach the scanned Form-A legal instrument signed by Candidate ({activePool?.nominee_name || citizen.full_name}),{' '}
              {selectedContribution?.landowner_name || activePool?.landowner_name || 'Landowner'}, and 2 independent witnesses.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Selected Contribution / Plot Context */}
            {activePoolContributions.length > 1 && (
              <div className="space-y-1.5">
                <Label htmlFor="form-a-contrib-select" className="text-xs font-semibold">
                  Contributing Landowner &amp; Land Share
                </Label>
                <select
                  id="form-a-contrib-select"
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                  value={selectedContributionId || ''}
                  onChange={(e) => setSelectedContributionId(e.target.value || null)}
                >
                  <option value="">Select contributing landowner...</option>
                  {activePoolContributions.map((c: any, idx: number) => (
                    <option key={c.id} value={c.id}>
                      {c.landowner_name || `Landowner ${idx + 1}`}
                      {c.plot_no ? ` · Plot ${c.plot_no}` : ''}
                      {c.khatian_no ? ` · Kh ${c.khatian_no}` : ''}
                      {` · ${Number(c.share_acres ?? 0).toFixed(4)} Acres`}
                      {c.signed_form_a_doc_id ? ' (Signed)' : ' (Pending)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedContribution && (
              <div className="rounded-xl border border-brand-soft bg-brand-soft/40 p-3 space-y-1 dark:border-brand-foreground-strong/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    {selectedContribution.landowner_name || activePool?.landowner_name || 'Contributing Landowner'}
                  </span>
                  <Badge variant="outline" className="text-[11px] px-1.5 py-0">
                    {Number(selectedContribution.share_acres ?? 0).toFixed(4)} Acres
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {[
                    selectedContribution.plot_no ? `Plot: ${selectedContribution.plot_no}` : null,
                    selectedContribution.khatian_no ? `Khatian: ${selectedContribution.khatian_no}` : null,
                    selectedContribution.mouza ? `Mouza: ${selectedContribution.mouza}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Statutory Nomination Contribution Deed'}
                </p>
              </div>
            )}
            {/* File Input */}
            <div className="rounded-xl border-2 border-dashed border-border p-5 text-center">
              <input
                id="form-a-file-input"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) setUploadFile(f)
                }}
              />
              <Label htmlFor="form-a-file-input" className="cursor-pointer space-y-2 block">
                <UploadCloud className="mx-auto h-9 w-8 text-brand" />
                <p className="font-semibold text-foreground">
                  {uploadFile ? uploadFile.name : 'Select scanned signed Form-A document'}
                </p>
              </Label>
              <p className="text-xs text-muted-foreground">PDF, PNG, or JPG up to 10 MB</p>
            </div>

            {/* Witness 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="w1_name" className="text-xs">Witness 1 Name</Label>
                <Input
                  id="w1_name"
                  placeholder="Full Name"
                  className="h-9 text-xs"
                  value={witness1Name}
                  onChange={(e) => setWitness1Name(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w1_contact" className="text-xs">Witness 1 Contact / Aadhaar</Label>
                <Input
                  id="w1_contact"
                  placeholder="Phone or Last 4"
                  className="h-9 text-xs"
                  value={witness1Contact}
                  onChange={(e) => setWitness1Contact(e.target.value)}
                />
              </div>
            </div>

            {/* Witness 2 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="w2_name" className="text-xs">Witness 2 Name</Label>
                <Input
                  id="w2_name"
                  placeholder="Full Name"
                  className="h-9 text-xs"
                  value={witness2Name}
                  onChange={(e) => setWitness2Name(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="w2_contact" className="text-xs">Witness 2 Contact / Aadhaar</Label>
                <Input
                  id="w2_contact"
                  placeholder="Phone or Last 4"
                  className="h-9 text-xs"
                  value={witness2Contact}
                  onChange={(e) => setWitness2Contact(e.target.value)}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFormAUploadOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isUploading || !uploadFile}
              onClick={handleUploadSignedFormA}
              variant="brand"
              className="gap-1.5"
            >
              {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              Upload &amp; Attach Form-A
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL 2: Candidate Checklist Details ─── */}
      <Dialog open={checklistOpen} onOpenChange={setChecklistOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CheckSquare className="h-5 w-5 text-info-600" />
              Candidate Statutory Intake Checklist
            </DialogTitle>
            <DialogDescription className="text-xs">
              Every document required for physical scrutiny at ECL Personnel Office
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-xl border p-3 space-y-1 bg-muted/20">
              <div className="flex justify-between items-center">
                <span className="font-bold text-foreground">1. Matriculation / Class 10th Certificate</span>
                <Badge variant="outline" className="border-success-300 text-success-700 text-xs">Verified</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Serves as conclusive proof of age and minimum educational qualification.
              </p>
            </div>

            <div className="rounded-xl border p-3 space-y-1 bg-muted/20">
              <div className="flex justify-between items-center">
                <span className="font-bold text-foreground">2. Land Loser Non-Employment Affidavit</span>
                <Badge variant="outline" className="border-info-300 text-info-700 text-xs">Under Review</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Executed on ₹100 Non-Judicial Stamp Paper declaring no other family member has obtained employment against this holding.
              </p>
            </div>

            <div className="rounded-xl border p-3 space-y-1 bg-muted/20">
              <div className="flex justify-between items-center">
                <span className="font-bold text-foreground">3. Police Verification Form</span>
                <Badge variant="outline" className="text-xs">Pending Station Report</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Character &amp; Antecedents certificate verified by local Police Station.
              </p>
            </div>

            <div className="rounded-xl border p-3 space-y-1 bg-muted/20">
              <div className="flex justify-between items-center">
                <span className="font-bold text-foreground">4. Medical Fitness Standard A-1</span>
                <Badge variant="outline" className="border-brand-300 text-brand-700 text-xs">Fit for Underground</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Clearance certificate from ECL Central Hospital Medical Board.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" onClick={() => setChecklistOpen(false)} className="w-full">
              Close Checklist
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL 3: Medical Board Instructions ─── */}
      <Dialog open={medicalSlipOpen} onOpenChange={setMedicalSlipOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Stethoscope className="h-5 w-5 text-brand-600" />
              Colliery Medical Board Examination Instructions
            </DialogTitle>
            <DialogDescription className="text-xs">
              Protocol for Candidate Initial Medical Examination under CMR 2017
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-900 dark:bg-brand-950/20 space-y-2">
              <p className="font-bold text-brand-900 dark:text-brand-200">
                Reporting Venue &amp; Timings
              </p>
              <p className="text-muted-foreground">
                ECL Central Hospital, Sanctoria, P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal.
                Reporting time: 08:30 AM sharp on scheduled examination date.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-foreground">Requirements to bring on the day:</p>
              <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                <li>Original PAN Card and Aadhaar Card.</li>
                <li>4 recent passport-size color photographs.</li>
                <li>Pre-filled Form-A nomination receipt.</li>
                <li>Candidate must report in fasting state (12 hours) for blood and sugar testing.</li>
              </ul>
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" onClick={() => setMedicalSlipOpen(false)} className="w-full">
              Understood
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── MODAL 4: Statutory Document Center (Form-A, Form-V & VI Downloads & Uploads) ─── */}
      {isDocumentCenterOpen && (
        <NomineeDocumentCenterModal
          open={isDocumentCenterOpen}
          onOpenChange={setIsDocumentCenterOpen}
          poolId={activePool?.pool_id || activePool?.id || submittedApp?.pool_id}
          applicationId={
            activeApp?.application_id ||
            activePool?.applications?.[0]?.application_id ||
            submittedApp?.application_id
          }
          applicationCode={
            activeApp?.application_code ||
            activePool?.applications?.[0]?.application_code ||
            submittedApp?.application_code
          }
          applicationState={effectiveAppState}
          signedFormADocId={activePool?.signed_form_a_doc_id}
          onOpenFormAUpload={
            isFormALocked
              ? undefined
              : () => {
                  setIsDocumentCenterOpen(false)
                  const firstPending = activePoolContributions.find((c: any) => !c.signed_form_a_doc_id)
                  openFormAUploadModal(firstPending?.id ?? activePoolContributions[0]?.id ?? null)
                }
          }
          onUploadSuccess={() => {
            onRefresh?.()
          }}
        />
      )}
    </div>
  )
}
