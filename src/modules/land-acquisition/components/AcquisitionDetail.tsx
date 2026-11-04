'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, AlertCircle, Layers } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Alert, AlertTitle, AlertDescription } from '@/shared/components/ui/alert'
import { Badge } from '@/shared/components/ui/badge'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { ScheduleDetail } from '../types'
import { AcquisitionDetailTabs } from './AcquisitionDetailTabs'
import { ProposalHeaderBar } from './sections/ProposalHeaderBar'
import { ProposalHeaderSection } from './sections/ProposalHeaderSection'
import { ProposalWorkflowActionsBanner } from './sections/ProposalWorkflowActionsBanner'
import { ProposalKpiStrip } from './sections/ProposalKpiStrip'

export function AcquisitionDetail({ schedule }: { schedule: ScheduleDetail }) {
  const t = useAppTranslation('land_acquisition')
  const router = useRouter()
  const [formXXIIStatus, setFormXXIIStatus] = useState<{
    exists: boolean
    status?: string
    instance_id?: string
    file?: {
      file_id: string
      original_name: string
      attached_at: string
      attached_by: string | null
      mime_type: string | null
      size_bytes: string | null
    } | null
    project_limits?: {
      project_id: string
      project_name: string
      total_land_limit_acres: string
      total_budget_ceiling: string
      total_employment_quota: number
    } | null
  } | null>(null)
  
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false)

  useEffect(() => {
    if (schedule.state !== 'Drafting') {
      fetch(`/api/proposals/${schedule.id}/form-xxii`)
        .then(res => res.json())
        .then(data => setFormXXIIStatus(data))
        .catch(console.error)
    }
  }, [schedule.id, schedule.state, isWorkspaceOpen])

  const handleGenerateForm = () => {
    setIsWorkspaceOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Hero Header & Collapsible Metadata */}
      <ProposalHeaderBar schedule={schedule} />

      {/* Surface 6.1: Proposal Workspace Header (Canonical StateBadge, Holder Strip, Review-Out, SLA) */}
      <ProposalHeaderSection schedule={schedule} />

      {/* Surface 6.2: Workflow Actions Banner (1-Click Forward, Return, Advisory Review & Readiness) */}
      <ProposalWorkflowActionsBanner schedule={schedule} />

      {/* KPI strip: gross RoR, net Annexure-C acres + invariant, plots, cost, quota */}
      <ProposalKpiStrip schedule={schedule} />

      {/* Collapsible Board Deviation Status */}
      {(formXXIIStatus?.exists && (formXXIIStatus?.status === 'APPROVED' || formXXIIStatus?.file)) && (
        <CollapsibleSectionCard
          title={t('detail.board_deviation_title')}
          subtitle={t('detail.board_deviation_desc')}
          icon={CheckCircle2}
          defaultOpen={false}
          badge={<Badge className="bg-brand text-white font-semibold">{t('detail.approved')}</Badge>}
        >
          <div className="space-y-4">
            {formXXIIStatus.project_limits && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground dark:text-success-soft-foreground">{t('detail.revised_land_limit')}</p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground950 dark:text-success-soft-foreground">
                    {Number(formXXIIStatus.project_limits.total_land_limit_acres).toLocaleString('en-IN', { maximumFractionDigits: 4 })} Ac
                  </p>
                </div>
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground dark:text-success-soft-foreground">{t('detail.revised_budget_ceiling')}</p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground950 dark:text-success-soft-foreground">
                    ₹ {Number(formXXIIStatus.project_limits.total_budget_ceiling).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground dark:text-success-soft-foreground">{t('detail.revised_employment_quota')}</p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground950 dark:text-success-soft-foreground">
                    {t('detail.persons', { count: formXXIIStatus.project_limits.total_employment_quota.toLocaleString('en-IN') })}
                  </p>
                </div>
              </div>
            )}

            {formXXIIStatus.file && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 bg-muted/20 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers className="h-4 w-4 shrink-0 text-success" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{formXXIIStatus.file.original_name}</p>
                    {formXXIIStatus.file.attached_at && (
                      <p className="text-xs text-muted-foreground">
                        {t('detail.uploaded_at', { date: new Date(formXXIIStatus.file.attached_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) })}
                      </p>
                    )}
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild className="shrink-0 bg-background text-xs">
                  <a href={`/api/files/${formXXIIStatus.file.file_id}/download`} target="_blank" rel="noreferrer">
                    {t('detail.download_pdf')}
                  </a>
                </Button>
              </div>
            )}
          </div>
        </CollapsibleSectionCard>
      )}

      {schedule.state === 'LimitBreached' && (
        <Alert variant="destructive" className="bg-destructive-soft/70 border-destructive dark:bg-destructive-soft/30 dark:border-destructive">
          <AlertCircle className="h-4 w-4 text-destructive" />
          <AlertTitle className="text-destructive-soft-foreground900 dark:text-destructive-soft-foreground200 font-bold">{t('detail.limit_breached_title')}</AlertTitle>
          <AlertDescription className="mt-2 text-destructive-soft-foreground dark:text-destructive-soft-foreground space-y-3">
            <p className="text-xs leading-relaxed">
              {t('detail.limit_breached_desc')}
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              <Button 
                variant="destructive" 
                size="sm" 
                onClick={handleGenerateForm} 
                className="shadow-xs text-xs font-semibold"
              >
                <Layers className="mr-1.5 h-3.5 w-3.5" />
                {formXXIIStatus?.exists ? t('detail.view_xxii') : t('detail.generate_xxii')}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Main Tabs Container */}
      <AcquisitionDetailTabs schedule={schedule} />

      <DocumentWorkspaceModal 
        isOpen={isWorkspaceOpen} 
        onOpenChange={setIsWorkspaceOpen} 
        templateCode="FORM_XXII" 
        businessId={schedule.id} 
      />
    </div>
  )
}
