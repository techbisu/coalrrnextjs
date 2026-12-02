'use client'

import * as React from 'react'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { FileText, Award, ShieldCheck, ExternalLink, CheckCircle2, Info } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  PossessionRecordEntity,
  UnlockGateStatus,
} from '@/modules/possession/interfaces/IPossessionRepository'

interface PossessionDocumentsTabProps {
  possession?: PossessionRecordEntity | null
  gateStatus?: UnlockGateStatus | null
  onLockRecord?: () => void
}

export function PossessionDocumentsTab({
  possession,
  gateStatus,
  onLockRecord,
}: PossessionDocumentsTabProps) {
  const t = useAppTranslation('possession')
  const [isDocModalOpen, setIsDocModalOpen] = React.useState(false)
  const [activeTemplateCode, setActiveTemplateCode] = React.useState<string>('FORM_IV_POSSESSION')
  const [activeBusinessId, setActiveBusinessId] = React.useState<string>('')

  return (
    <div className="space-y-6">
      {/* CARD 1: Form-II (M3 Upstream Prerequisite) */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                {t('ui.documents.form_ii_title')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('ui.documents.form_ii_desc')}
              </CardDescription>
            </div>
            {possession?.form_ii_instance_id ? (
              <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" />
                Verified in M3 (Signed)
              </Badge>
            ) : (
              <Badge variant="outline" className="border-warning bg-warning-soft text-brand-foreground-strong text-xs">
                <Info className="mr-1 h-3.5 w-3.5 text-warning" />
                Pending in M3
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg border border-border/70 p-4 bg-muted/20 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-foreground">M3 Upstream Instance ID</span>
              <p className="text-xs font-mono text-muted-foreground">
                {possession?.form_ii_instance_id || 'Referenced from M3 Title Scrutiny dossier'}
              </p>
            </div>
            {possession?.form_ii_instance_id && (
              <Button
                variant="outline"
                size="sm"
                className="text-xs gap-1.5"
                onClick={() => {
                  setActiveTemplateCode('CLAIM_FORM_II')
                  setActiveBusinessId(possession.form_ii_instance_id!)
                  setIsDocModalOpen(true)
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Preview Form-II
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/30 p-2 rounded border border-border/50">
            <Info className="h-3.5 w-3.5 text-primary shrink-0" />
            <span>
              <strong>Statutory Boundary:</strong> M5 does not generate Form-II. It verifies certified completion by Land Clerk, Surveyor, Mine Manager, and Project Officer prior to field dispatch.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* CARD 2: Form-III (M3 Upstream Public Notice & Dispute Clearance) */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                {t('ui.documents.form_iii_title')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('ui.documents.form_iii_desc')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5">
              {gateStatus?.window_cleared ? (
                <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" />
                  21d Window Cleared
                </Badge>
              ) : (
                <Badge variant="outline" className="border-warning bg-warning-soft text-brand-foreground-strong text-xs">
                  21d Window Active
                </Badge>
              )}
              {(gateStatus?.active_grievance_count ?? 0) === 0 ? (
                <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                  0 Active Grievances
                </Badge>
              ) : (
                <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs">
                  {gateStatus?.active_grievance_count} Active Grievances
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-border/70 p-4 bg-muted/20 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-foreground">Publication Traceability Reference</span>
              <p className="text-xs font-mono text-muted-foreground">
                {possession?.form_iii_publication_id || '—'}
              </p>
            </div>
            <Badge variant="secondary" className="text-xs">
              Public Objection Period Expired
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* CARD 3: Form-IV (M5 Physical Possession Certificate — Sole M5 Deliverable) */}
      <Card className="border-border bg-card shadow-sm border-l-4 border-l-primary">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Award className="h-4 w-4 text-success" />
                {t('ui.documents.form_iv_title')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('ui.documents.form_iv_desc')}
              </CardDescription>
            </div>
            {possession?.status === 'SIGNED_LOCKED' ? (
              <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                <ShieldCheck className="mr-1 h-3.5 w-3.5 text-success" />
                Signed & Locked (Immutable)
              </Badge>
            ) : (
              <Badge variant="outline" className="border-warning text-brand-foreground-strong bg-warning-soft text-xs">
                M5 Generated Document
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Manager Signature Status */}
            <div className="p-3 rounded-lg border border-border/70 bg-muted/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">{t('ui.documents.manager_signature')}</span>
                {possession?.manager_signed ? (
                  <Badge variant="outline" className="text-success-soft-foreground border-success bg-success-soft text-xs ">
                    Signed
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-brand-foreground-strong border-warning bg-warning-soft text-xs ">
                    Pending
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Signatory: {possession?.manager_signed_by || 'Awaiting Mine Manager sign-off'}
              </p>
            </div>

            {/* Collector Signature Status (Paper World) */}
            <div className="p-3 rounded-lg border border-border/70 bg-muted/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">{t('ui.documents.collector_signature')}</span>
                {possession?.collector_signed ? (
                  <Badge variant="outline" className="text-success-soft-foreground border-success bg-success-soft text-xs ">
                    {t('ui.documents.recorded_from_paper')}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground text-xs ">
                    {t('ui.documents.external_offline')}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Collector Name: {possession?.collector_signed_name || 'Recorded upon physical return'}
              </p>
            </div>
          </div>

          {possession?.collector_proof_file_id && (
            <div className="flex items-center justify-between p-3 rounded-lg border border-border/60 bg-muted/20">
              <span className="text-xs font-medium">{t('ui.documents.proof_attached')}</span>
              <Badge variant="secondary" className="font-mono text-xs">
                {possession.collector_proof_file_id}
              </Badge>
            </div>
          )}

          {possession?.form_iv_instance_id && (
            <div className="flex items-center justify-between p-3 rounded-lg border border-border/60 bg-muted/20">
              <div className="space-y-0.5">
                <span className="text-xs font-medium">Form-IV Document Instance</span>
                <p className="text-xs font-mono text-muted-foreground">{possession.form_iv_instance_id}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-xs gap-1.5"
                onClick={() => {
                  setActiveTemplateCode('FORM_IV_POSSESSION')
                  setActiveBusinessId(possession.form_iv_instance_id || possession.possession_id)
                  setIsDocModalOpen(true)
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t('ui.documents.view_form_iv')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Document Workspace Modal for Form-IV execution & preview */}
      <DocumentWorkspaceModal
        isOpen={isDocModalOpen}
        onOpenChange={setIsDocModalOpen}
        templateCode={activeTemplateCode}
        businessId={activeBusinessId || possession?.possession_id || 'DOC-FORM-IV-PREVIEW'}
        contextId={possession?.proposal_id}
      />
    </div>
  )
}
