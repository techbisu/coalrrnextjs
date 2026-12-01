'use client'

import * as React from 'react'
import { Card, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  ShieldCheck,
  CheckCircle2,
  FileSignature,
  Lock,
} from 'lucide-react'

interface AntiDupSignature {
  role: string
  signed_by: string
  signed_at: string
}

interface PayrollAntiDupTabProps {
  payroll: {
    id: string
    payroll_code: string
    state: string
    meta?: string | null
  }
}

const SIGNATURE_ROLES = [
  {
    role: 'SURVEYOR',
    labelKey: 'antidup_role_surveyor',
    label: 'Unit Surveyor',
    descKey: 'antidup_role_surveyor_desc',
    description: 'Certifies physical plot boundaries and that no previous compensation or award was disbursed on these khesra/survey plots.',
  },
  {
    role: 'LAND_OFFICER',
    labelKey: 'antidup_role_land_officer',
    label: 'Land Dealing Official',
    descKey: 'antidup_role_land_officer_desc',
    description: 'Certifies verification against Tehsil / District Land Records Register and confirms non-litigated ownership status.',
  },
  {
    role: 'MINE_MANAGER',
    labelKey: 'antidup_role_mine_manager',
    label: 'Mine Manager',
    descKey: 'antidup_role_mine_manager_desc',
    description: 'Certifies demarcated operational boundary requirements and unencumbered physical possession by the colliery.',
  },
  {
    role: 'PROJECT_OFFICER',
    labelKey: 'antidup_role_project_officer',
    label: 'Project Officer / Agent',
    descKey: 'antidup_role_project_officer_desc',
    description: 'Final executive statutory sign-off certifying complete non-duplication and authorizing submission for Area Vetting.',
  },
]

export function PayrollAntiDupTab({ payroll }: PayrollAntiDupTabProps) {
  const t = useAppTranslation('payroll_builder')
  const qc = useQueryClient()
  const [docModalOpen, setDocModalOpen] = React.useState(false)

  let metaObj: Record<string, any> = {}
  try {
    metaObj = payroll.meta ? (typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta) : {}
  } catch {
    metaObj = {}
  }

  const signatures: AntiDupSignature[] = Array.isArray(metaObj.anti_duplication_signatures)
    ? metaObj.anti_duplication_signatures
    : []

  const isAllSigned = signatures.length >= 4

  const signMutation = useMutation({
    mutationFn: async (role: string) => {
      const res = await fetch(`/api/payrolls/${payroll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sign_antidup',
          role,
          signature_date: new Date().toISOString(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('antidup_sign_error', 'Failed to sign anti-duplication certificate'))
      return data
    },
    onSuccess: (data, role) => {
      toast.success(t('antidup_signed', { role }, 'Statutory signature recorded for {role}'))
      qc.invalidateQueries({ queryKey: ['payroll', payroll.id] })
      qc.invalidateQueries({ queryKey: ['payrolls'] })
    },
    onError: (e: Error) => {
      toast.error(t('antidup_sign_failed_title', 'Signature failed'), { description: e.message })
    },
  })

  return (
    <div className="space-y-6">
      {/* Overview Status Card */}
      <Card className={`border ${isAllSigned ? 'border-success bg-success-soft/50 dark:bg-success-soft/20 dark:border-success' : 'border-border bg-card'}`}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full ${isAllSigned ? 'bg-success-soft text-success dark:bg-success-soft/30' : 'bg-primary/10 text-primary'}`}>
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base font-bold">
                  {t('antidup_title', 'Anti-Duplication Certificate (Checklist CL-1.1(3))')}
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('antidup_desc', 'Statutory 4-point sequential certification guaranteeing no duplicate compensation or employment claim exists.')}
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={`font-mono text-xs ${isAllSigned ? 'border-success bg-success-soft text-success-soft-foreground dark:bg-success-soft/50 dark:text-success-soft-foreground' : 'border-warning bg-warning-soft text-warning-soft-foreground'}`}
              >
                {t('antidup_count', { count: signatures.length }, '{count} of 4 Signatures')}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                className="text-xs h-8 gap-1.5"
                onClick={() => setDocModalOpen(true)}
              >
                <FileSignature className="h-3.5 w-3.5 text-muted-foreground" />
                <span>{t('antidup_doc', 'Certificate Document')}</span>
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Sequential 4-Signature Stepper */}
      <div className="space-y-3">
        {SIGNATURE_ROLES.map((item, idx) => {
          const signed = signatures.find((s) => s.role === item.role)
          const isDrafting = dbValueToWorkflowStage(payroll.state) === WORKFLOW_STAGE.DRAFTING
          // sequential rule: can sign if all previous signed AND in Drafting state
          const isPrevSigned = idx === 0 || !!signatures.find((s) => s.role === SIGNATURE_ROLES[idx - 1].role)
          const canSign = isDrafting && isPrevSigned && !signed
          const isLocked = !signed && (!isPrevSigned || !isDrafting)

          return (
            <div
              key={item.role}
              className={`rounded-xl border p-4 transition-all duration-200 ${
                signed
                  ? 'border-success bg-success-soft/30 dark:border-success/60 dark:bg-success-soft/40'
                  : canSign
                  ? 'border-border bg-card hover:border-border/80 shadow-sm'
                  : 'border-border/40 bg-muted/20 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      signed
                        ? 'bg-brand text-white'
                        : canSign
                        ? 'bg-primary/20 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {signed ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : isLocked ? (
                      <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      idx + 1
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{t(item.labelKey, item.label)}</span>
                      <span className="font-mono text-xs text-muted-foreground">({item.role})</span>
                    </div>
                    <p className="text-xs text-muted-foreground max-w-xl">{t(item.descKey, item.description)}</p>
                    {signed && (
                      <p className="text-xs text-success-soft-foreground dark:text-success-soft-foreground font-medium pt-1">
                        {t('antidup_signed_by', { name: signed.signed_by, date: new Date(signed.signed_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) }, 'Digitally signed by {name} on {date}')}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  {signed ? (
                    <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs gap-1 py-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      {t('antidup_certified', 'Certified')}
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      disabled={!canSign || signMutation.isPending}
                      className="h-8 text-xs bg-brand hover:bg-brand/90 text-white"
                      title={!isDrafting ? 'Signatures are strictly restricted to Drafting phase' : undefined}
                      onClick={() => signMutation.mutate(item.role)}
                    >
                      {signMutation.isPending ? t('antidup_signing', 'Signing...') : t('antidup_sign', 'Sign & Certify')}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Document Workspace Modal */}
      {docModalOpen && (
        <DocumentWorkspaceModal
          isOpen={docModalOpen}
          onOpenChange={setDocModalOpen}
          templateCode="ANTI_DUP_CERT_CL1"
          businessId={payroll.id}
          contextId={payroll.id}
        />
      )}
    </div>
  )
}
