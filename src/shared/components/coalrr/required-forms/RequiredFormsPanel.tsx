'use client'

import * as React from 'react'
import { FileText, PenTool, Clock, CheckCircle2, Plus, AlertCircle, Loader2, Eye, ArrowRight } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useRequiredForms, RequiredFormTemplate, RequiredFormInstance } from './useRequiredForms'
import { toast } from 'sonner'
import { format } from 'date-fns'

interface RequiredFormsPanelProps {
  proposalId: string
  currentState: string
  moduleCode: string
  userPermissions: string[]
  userRoles: string[]
  acqModeId?: number
  onGenerateForm?: (templateCode: string) => void
  onSignForm?: (instanceId: string, templateCode: string) => void
  onViewForm?: (instanceId: string, templateCode: string) => void
  className?: string
}

export function RequiredFormsPanel({
  proposalId,
  currentState,
  moduleCode,
  userPermissions,
  userRoles,
  acqModeId,
  onGenerateForm,
  onSignForm,
  onViewForm,
  className,
}: RequiredFormsPanelProps) {
  const t = useAppTranslation('land_acquisition')
  
  const {
    generateable,
    signable,
    waitingForOthers,
    completed,
    isLoading,
    error,
    refetch,
  } = useRequiredForms({
    proposalId,
    currentState,
    moduleCode,
    userPermissions,
    userRoles,
    acqModeId,
    onGenerate: onGenerateForm ? async (code) => onGenerateForm(code) : undefined,
  })

  if (isLoading) {
    return (
      <Card className={className}>
        <CardContent className="py-8 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">{t('forms.loading', 'Loading required forms...')}</p>
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card className={className}>
        <CardContent className="py-8 text-center text-destructive">
          <AlertCircle className="mx-auto h-6 w-6" />
          <p className="mt-2">{t('forms.error', 'Failed to load forms')}</p>
          <Button variant="outline" size="sm" onClick={refetch} className="mt-2">
            {t('common.retry', 'Retry')}
          </Button>
        </CardContent>
      </Card>
    )
  }

  const hasAnyForms = generateable.length > 0 || signable.length > 0 || waitingForOthers.length > 0 || completed.length > 0

  if (!hasAnyForms) {
    return (
      <Card className={className}>
        <CardContent className="py-8 text-center">
          <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            {t('forms.no_forms_state', 'No forms required for current workflow stage')}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {t('forms.state_label', 'State:')} <code className="ml-1">{currentState}</code>
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className={className}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            {t('forms.required_forms_title', 'Required Forms')}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t('forms.workflow_context', 'Workflow:')} <code className="ml-1 px-1.5 py-0.5 bg-muted rounded text-xs">{currentState}</code>
            {' '}·{' '}
            {t('forms.module_context', 'Module:')} <code className="ml-1 px-1.5 py-0.5 bg-muted rounded text-xs">{moduleCode}</code>
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={refetch}>
          <Loader2 className="mr-1 h-4 w-4" />
          {t('common.refresh', 'Refresh')}
        </Button>
      </div>

      {/* Sections */}
      <div className="space-y-4">
        {/* GENERATE SECTION */}
        {generateable.length > 0 && (
          <FormSection
            title={t('forms.generate_section', 'Generate Forms')}
            subtitle={t('forms.generate_subtitle', 'Forms available to generate for current stage')}
            icon={Plus}
            iconClassName="text-green-600"
            count={generateable.length}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {generateable.map((form) => (
                <GenerateFormCard
                  key={form.templateCode}
                  form={form}
                  onGenerate={form.generateAction}
                  onView={() => onViewForm?.(form.templateCode, form.templateCode)}
                />
              ))}
            </div>
          </FormSection>
        )}

        {/* SIGN SECTION - My Pending Signatures */}
        {signable.length > 0 && (
          <FormSection
            title={t('forms.sign_section', 'Sign Documents')}
            subtitle={t('forms.sign_subtitle', 'Documents requiring your signature to proceed')}
            icon={PenTool}
            iconClassName="text-amber-600"
            count={signable.length}
            badgeVariant="warning"
          >
            <div className="space-y-3">
              {signable.map(({ instance, requirement }) => (
                <SignFormCard
                  key={instance.instanceId}
                  instance={instance}
                  requirement={requirement}
                  onSign={() => onSignForm?.(instance.instanceId, instance.templateCode)}
                  onView={() => onViewForm?.(instance.instanceId, instance.templateCode)}
                />
              ))}
            </div>
          </FormSection>
        )}

        {/* WAITING FOR OTHERS SECTION */}
        {waitingForOthers.length > 0 && (
          <FormSection
            title={t('forms.waiting_section', 'Waiting for Others')}
            subtitle={t('forms.waiting_subtitle', 'Documents pending signatures from other roles')}
            icon={Clock}
            iconClassName="text-blue-600"
            count={waitingForOthers.length}
            badgeVariant="secondary"
          >
            <div className="space-y-3">
              {waitingForOthers.map(({ instance, requirement }) => (
                <WaitingFormCard
                  key={instance.instanceId}
                  instance={instance}
                  requirement={requirement}
                  onView={() => onViewForm?.(instance.instanceId, instance.templateCode)}
                />
              ))}
            </div>
          </FormSection>
        )}

        {/* COMPLETED SECTION */}
        {completed.length > 0 && (
          <FormSection
            title={t('forms.completed_section', 'Completed')}
            subtitle={t('forms.completed_subtitle', 'Fully signed and sealed documents')}
            icon={CheckCircle2}
            iconClassName="text-green-600"
            count={completed.length}
            badgeVariant="success"
            collapsible
            defaultOpen={false}
          >
            <div className="space-y-2">
              {completed.map(({ instance, requirement }) => (
                <CompletedFormCard
                  key={instance.instanceId}
                  instance={instance}
                  requirement={requirement}
                  onView={() => onViewForm?.(instance.instanceId, instance.templateCode)}
                />
              ))}
            </div>
          </FormSection>
        )}
      </div>
    </div>
  )
}

/* ── Section Wrapper ── */
interface FormSectionProps {
  title: string
  subtitle: string
  icon: React.ComponentType<{ className?: string }>
  iconClassName: string
  count: number
  badgeVariant?: 'default' | 'warning' | 'secondary' | 'success'
  collapsible?: boolean
  defaultOpen?: boolean
  children: React.ReactNode
}

function FormSection({ title, subtitle, icon: Icon, iconClassName, count, badgeVariant = 'default', collapsible, defaultOpen = true, children }: FormSectionProps) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen)
  const t = useAppTranslation('land_acquisition')

  return (
    <Card className="overflow-hidden">
      <CardHeader className="px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-1.5 rounded-lg bg-muted/50 ${iconClassName}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-medium text-foreground">{title}</h4>
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={badgeVariant} className="text-xs">{count}</Badge>
            {collapsible && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(!isOpen)}
                aria-label={isOpen ? t('common.collapse') : t('common.expand')}
              >
                {isOpen ? '−' : '+'}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      {isOpen && <CardContent className="px-4 pb-4">{children}</CardContent>}
    </Card>
  )
}

/* ── Generate Card ── */
interface GenerateFormCardProps {
  form: RequiredFormTemplate
  onGenerate?: () => Promise<void>
  onView?: () => void
}

function GenerateFormCard({ form, onGenerate, onView }: GenerateFormCardProps) {
  const t = useAppTranslation('land_acquisition')
  const [isGenerating, setIsGenerating] = React.useState(false)

  const handleGenerate = async () => {
    if (!onGenerate) return
    setIsGenerating(true)
    try {
      await onGenerate()
      toast.success(t('forms.generated', 'Form generated successfully'))
    } catch (err: any) {
      toast.error(t('forms.generate_failed'), { description: err.message })
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <Card className="border-green-200 bg-green-50/30">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <h5 className="font-medium text-foreground truncate">{form.templateName}</h5>
            {form.description && <p className="text-xs text-muted-foreground mt-1">{form.description}</p>}
            <p className="text-[10px] text-muted-foreground mt-1">
              {t('forms.template_code', 'Code:')} <code className="ml-1">{form.templateCode}</code>
            </p>
          </div>
        </div>
        <Separator className="my-3" />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="flex-1"
            onClick={handleGenerate}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <>
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                {t('forms.generating', 'Generating...')}
              </>
            ) : (
              <>
                <Plus className="mr-1 h-3 w-3" />
                {t('forms.generate', 'Generate')}
              </>
            )}
          </Button>
          {onView && (
            <Button variant="ghost" size="sm" onClick={onView}>
              <Eye className="h-3 w-3" />
              <span className="sr-only">{t('common.view', 'View')}</span>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/* ── Sign Card ── */
interface SignFormCardProps {
  instance: any
  requirement: any
  onSign?: () => void
  onView?: () => void
}

function SignFormCard({ instance, requirement, onSign, onView }: SignFormCardProps) {
  const t = useAppTranslation('land_acquisition')
  const myPending = requirement.segmentedRules.myPendingSignatures
  const nextPending = myPending[0]
  const othersPending = requirement.segmentedRules.otherPendingSignatures
  const appliedCount = requirement.segmentedRules.applied.length
  const totalRequired = requirement.totalRequired

  return (
    <Card className="border-amber-200 bg-amber-50/30">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h5 className="font-medium text-foreground">{instance.templateCode}</h5>
              <Badge variant="warning" className="text-xs">
                {t('forms.action_required', 'Action Required')}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('forms.status', 'Status:')} <span className="font-medium ml-1">{instance.status}</span>
              {' | '}
              {t('forms.progress', 'Progress:')} <span className="font-medium ml-1">{appliedCount}/{totalRequired}</span>
            </p>
            {nextPending && (
              <div className="mt-2 p-2 bg-amber-100 rounded text-xs">
                <span className="font-medium text-amber-900">
                  {t('forms.next_signature', 'Next signature:')}
                </span>{' '}
                <code className="text-amber-800">{nextPending.sig_permission}</code>
                {' '}(Step {nextPending.display_order} of {totalRequired})
              </div>
            )}
            {othersPending.length > 0 && (
              <p className="text-[10px] text-muted-foreground mt-1">
                {t('forms.also_waiting', 'Also waiting for:')} {' '}
                {othersPending.map(p => p.sig_permission).join(', ')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" onClick={onSign} className="whitespace-nowrap">
              <PenTool className="mr-1 h-3 w-3" />
              {t('forms.sign', 'Sign')}
            </Button>
            {onView && (
              <Button variant="ghost" size="sm" onClick={onView}>
                <Eye className="h-3 w-3" />
                <span className="sr-only">{t('common.view', 'View')}</span>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/* ── Waiting Card ── */
interface WaitingFormCardProps {
  instance: any
  requirement: any
  onView?: () => void
}

function WaitingFormCard({ instance, requirement, onView }: WaitingFormCardProps) {
  const t = useAppTranslation('land_acquisition')
  const othersPending = requirement.segmentedRules.otherPendingSignatures
  const appliedCount = requirement.segmentedRules.applied.length
  const totalRequired = requirement.totalRequired

  return (
    <Card className="border-blue-200 bg-blue-50/30">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h5 className="font-medium text-foreground">{instance.templateCode}</h5>
              <Badge variant="secondary" className="text-xs">
                {t('forms.waiting', 'Waiting')}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('forms.status', 'Status:')} <span className="font-medium ml-1">{instance.status}</span>
              {' | '}
              {t('forms.progress', 'Progress:')} <span className="font-medium ml-1">{appliedCount}/{totalRequired}</span>
            </p>
            {othersPending.length > 0 && (
              <div className="mt-2 space-y-1">
                {othersPending.map((p, i) => (
                  <div key={i} className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                    <code className="text-blue-700">{p.sig_permission}</code>
                    <span>(Step {p.display_order})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onView && (
              <Button variant="ghost" size="sm" onClick={onView}>
                <Eye className="h-3 w-3" />
                <span className="sr-only">{t('common.view', 'View')}</span>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/* ── Completed Card ── */
interface CompletedFormCardProps {
  instance: any
  requirement: any
  onView?: () => void
}

function CompletedFormCard({ instance, requirement, onView }: CompletedFormCardProps) {
  const t = useAppTranslation('land_acquisition')
  const signedAt = instance.signatureInfo?.signedAt

  return (
    <Card className="border-green-200 bg-green-50/30">
      <CardContent className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-1.5 rounded-lg bg-green-100">
              <CheckCircle2 className="h-4 w-4 text-green-700" />
            </div>
            <div className="min-w-0">
              <h5 className="font-medium text-foreground truncate">{instance.templateCode}</h5>
              <p className="text-xs text-muted-foreground">
                {t('forms.completed', 'Fully signed')} {signedAt ? `· ${format(new Date(signedAt), 'dd MMM yyyy')}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onView && (
              <Button variant="ghost" size="sm" onClick={onView}>
                <Eye className="h-3 w-3" />
                <span className="sr-only">{t('common.view', 'View')}</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" className="text-green-700 hover:bg-green-100">
              <FileText className="h-3 w-3" />
              <span className="sr-only">{t('forms.download', 'Download')}</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default RequiredFormsPanel