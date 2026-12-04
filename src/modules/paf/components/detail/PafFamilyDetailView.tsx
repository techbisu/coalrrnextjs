'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import QRCode from 'qrcode'
import {
  Users,
  MapPin,
  Ruler,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  CreditCard,
  Landmark,
  Edit,
  FileCheck,
  Lock,
  Layers,
  Sparkles,
  QrCode as QrCodeIcon,
  HelpCircle,
  Printer,
  User,
} from 'lucide-react'

import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Badge } from '@/shared/components/ui/badge'
import { Label } from '@/shared/components/ui/label'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/shared/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { StateBadge } from '@/shared/components/coalrr'
import { PafOverviewTab } from './PafOverviewTab'
import { PafMembersSection } from './PafMembersSection'
import { PafAssetsSection } from './PafAssetsSection'
import {
  GenericWorkflowActionCenter,
  UnifiedWorkflowTimeline,
  StageProgressLine,
} from '@/shared/components/coalrr/workflow'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { PafCardModal } from '@/modules/paf/components/card'
import { timeAgo } from '@/lib/utils/formatters'

export interface PafFamilyDetailViewProps {
  proposalId: string
  pafId: string
}

export function PafFamilyDetailView({ proposalId, pafId }: PafFamilyDetailViewProps) {
  const t = useTranslations('paf_census')
  const router = useRouter()
  const queryClient = useQueryClient()

  // State for Modals
  const [justificationModalOpen, setJustificationModalOpen] = useState(false)
  const [cardModalOpen, setCardModalOpen] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState<any | null>(null)
  const [justificationText, setJustificationText] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)

  // 1. Fetch Family Detail
  const { data: family, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['paf-family-detail', pafId],
    queryFn: async () => {
      const res = await fetch(`/api/paf/family/${pafId}`)
      if (!res.ok) {
        throw new Error(t('errors.load_failed', { defaultMessage: 'Failed to load family details' }))
      }
      const json = await res.json()
      return json.data || json
    },
    enabled: !!pafId,
  })

  // Generate QR code data URL when card data is available
  useEffect(() => {
    if (family?.card?.qr_code_data) {
      QRCode.toDataURL(family.card.qr_code_data, { width: 140, margin: 1 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(null))
    } else if (family?.paf_id) {
      QRCode.toDataURL(`PAF:${family.paf_id}|PAN:${family.pan_last4 || ''}|CAT:${family.category || ''}`, { width: 140, margin: 1 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(null))
    }
  }, [family])

  // 2. Workflow Transitions
  const handleWorkflowAction = async (transitionName: string) => {
    try {
      if (transitionName === 'SUBMIT') {
        const res = await fetch(`/api/paf/family/${pafId}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ comments: t('comments.submitted_survey', { defaultMessage: 'Submitted for Field Survey' }) }),
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'Submission failed')
        }
        toast.success(t('messages.submitted_success', { defaultMessage: 'Submitted for field survey successfully.' }))
        refetch()
      } else if (transitionName === 'VERIFY_PAN') {
        const res = await fetch(`/api/paf/family/${pafId}/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pan_verified: true, comments: t('comments.pan_verified_officer', { defaultMessage: 'Officer verified PAN and identity' }) }),
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'PAN verification failed')
        }
        toast.success(t('messages.pan_verified_success', { defaultMessage: 'PAN and identity verified successfully.' }))
        refetch()
      } else if (transitionName === 'LOCK_CENSUS') {
        const res = await fetch(`/api/paf/family/${pafId}/lock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ comments: t('comments.final_census_lock_approved', { defaultMessage: 'Final census lock approved by Area Officer' }) }),
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'Locking census failed')
        }
        toast.success(t('messages.locked_success', { defaultMessage: 'Census register locked and final FULL card generated!' }))
        refetch()
      } else if (transitionName === 'UNLOCK_FOR_AMENDMENT') {
        const res = await fetch(`/api/paf/family/${pafId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: t('comments.reverted_for_amendment', {
              defaultMessage: 'Authorized recall to Field Survey for census amendment',
            }),
          }),
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'Unlocking census failed')
        }
        toast.success(
          t('messages.unlocked_success', {
            defaultMessage: 'Census reopened for survey amendments.',
          })
        )
        refetch()
      }
      queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
    } catch (err: any) {
      toast.error(err.message || 'Workflow transition failed')
    }
  }

  // 3. Save Justification Mutation
  const saveJustificationMutation = useMutation({
    mutationFn: async ({ assetId, text }: { assetId: string; text: string }) => {
      const res = await fetch(`/api/paf/family/${pafId}/assets/${assetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ justification: text }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to update justification')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success(t('messages.justification_saved', { defaultMessage: 'Officer justification saved.' }))
      setJustificationModalOpen(false)
      refetch()
    },
    onError: (err: any) => {
      toast.error(err.message || t('errors.save_justification_failed', { defaultMessage: 'Failed to save justification' }))
    },
  })

  const openJustificationModal = (asset: any) => {
    setSelectedAsset(asset)
    setJustificationText(asset.justification || '')
    setJustificationModalOpen(true)
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center space-y-4 min-h-[400px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
        <p className="text-sm text-muted-foreground">{t('pages.loading_family', { defaultMessage: 'Loading PAF family record...' })}</p>
      </div>
    )
  }

  if (isError || !family) {
    return (
      <div className="space-y-6">
        <BackButton onClick={() => router.push('/paf-census')}>
          {t('pages.back_to_register', { defaultMessage: 'Back to Registry' })}
        </BackButton>
        <div className="border border-destructive/20 bg-destructive/5 rounded-xl p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
          <h2 className="text-lg font-semibold text-destructive">{t('pages.error_loading', { defaultMessage: 'Failed to load record' })}</h2>
          <p className="text-sm text-muted-foreground">{(error as Error)?.message || 'Record not found.'}</p>
        </div>
      </div>
    )
  }

  const assets = family.assets || []
  const members = family.members || []
  const card = family.card || null

  // Guard check: any FLAGGED asset lacking justification
  const unresolvedFlagged = assets.some(
    (a: any) => a.freeze_status === 'FLAGGED' && (!a.justification || a.justification.trim() === '')
  )

  return (
    <div className="space-y-6">
      {/* 1. Header with Breadcrumb, Family Head, PAN, Category, StateBadge */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <BackButton onClick={() => router.push('/paf-census')}>
            {t('pages.back_to_register', { defaultMessage: 'Back to Registry' })}
          </BackButton>

          {family.census_state !== 'LOCKED' ? (
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href={`/paf-census/${proposalId || family.proposal_id}/new?pafId=${pafId}`}>
                <Edit className="w-3.5 h-3.5" /> {t('actions.edit_census', { defaultMessage: 'Edit Census' })}
              </Link>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-warning-600 dark:text-warning-400 border-warning-500/40 hover:bg-warning-500/10"
              onClick={() => handleWorkflowAction('UNLOCK_FOR_AMENDMENT')}
            >
              <Edit className="w-3.5 h-3.5" /> {t('actions.unlock_amendment', { defaultMessage: 'Unlock for Amendment' })}
            </Button>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{family.family_head_name}</h1>
              <StateBadge state={family.census_state} size="md" />
              <Badge variant="outline" className="font-mono text-xs bg-muted">
                {t(`categories.${family.category}`, { defaultMessage: family.category })}
              </Badge>
              {family.pan_verified ? (
                <Badge className="bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground border-success gap-1">
                  <CheckCircle2 className="w-3 h-3" /> {t('pan.verified', { defaultMessage: 'PAN Verified' })}
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground border-warning gap-1">
                  <Clock className="w-3 h-3" /> {t('pan.unverified', { defaultMessage: 'PAN Unverified' })}
                </Badge>
              )}
              {family.is_displaced ? (
                <Badge className="bg-warning-500/10 text-warning-700 dark:text-warning-400 border-warning-500/30 gap-1 text-xs">
                  <MapPin className="w-3 h-3" /> {t('status.displaced_title', { defaultMessage: 'Displaced PAF (M10 Colony Plot & House Grant Eligible)' })}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  {t('status.affected_title', { defaultMessage: 'Affected Family (Allowances Only)' })}
                </Badge>
              )}
            </div>

            {/* Key Meta Strip — strictly PAN only, Aadhaar removed */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
              <span>
                {t('pages.paf_id_label', { defaultMessage: 'PAF ID:' })}{' '}
                <strong className="font-mono text-foreground font-semibold">{family.paf_id}</strong>
              </span>
              <span>•</span>
              <span>
                {t('fields.pan', { defaultMessage: 'PAN:' })}{' '}
                <strong className="font-mono text-foreground">••••••••{family.pan_last4}</strong>
              </span>
              <span>•</span>
              <span>{t('pages.project', { defaultMessage: 'Project:' })} <strong>{family.proj_cd}</strong></span>
              <span>•</span>
              <span>{t('pages.registered', { defaultMessage: 'Registered:' })} {timeAgo(family.entry_ts)}</span>
            </div>
          </div>

          {/* Demographic Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            {family.is_bpl && (
              <Badge variant="secondary" className="text-xs bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft/40 dark:text-brand-soft-foreground">
                {t('flags.bpl_family', { defaultMessage: 'BPL Family' })}
              </Badge>
            )}
            {family.is_female_headed && (
              <Badge variant="secondary" className="text-xs bg-info-soft text-info-soft-foreground dark:bg-info-soft/40 dark:text-info-soft-foreground">
                {t('flags.female_headed', { defaultMessage: 'Female-Headed' })}
              </Badge>
            )}
            {family.has_disabled_member && (
              <Badge variant="secondary" className="text-xs bg-info-soft text-info dark:bg-info/40 dark:text-info-soft-foreground">
                {t('flags.disabled_member', { defaultMessage: 'Disabled Member' })}
              </Badge>
            )}
            {family.sc_st_obc && (
              <Badge variant="outline" className="text-xs">
                {family.sc_st_obc}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Canonical Workflow Stage Progress Bar (DEC-40) */}
      <StageProgressLine
        workflowCode="PAF_FAMILY"
        currentStateCode={family.state || family.census_state || 'INTAKE'}
      />

      {/* 2. 12-Column Responsive Workspace Grid (8 cols Main Tabs + 4 cols Action Sidebar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Tabbed Area (8 cols) */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="w-fit flex-wrap">
              <TabsTrigger value="overview" className="gap-1.5">
                <User className="h-3.5 w-3.5" />
                <span>{t('tabs.overview', { defaultMessage: 'Overview & Head' })}</span>
              </TabsTrigger>
              <TabsTrigger value="members" className="gap-1.5">
                <Users className="h-3.5 w-3.5" />
                <span>{t('tabs.members', { defaultMessage: 'Family Members' })}</span>
                <Badge variant="outline" className="ml-1 text-xs font-mono">
                  {members.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="assets" className="gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                <span>{t('tabs.assets', { defaultMessage: 'Assets & Property' })}</span>
                <Badge variant="outline" className="ml-1 text-xs font-mono">
                  {assets.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="checklist" className="gap-1.5">
                <FileCheck className="h-3.5 w-3.5" />
                <span>{t('tabs.checklist', { defaultMessage: 'Statutory Checklist' })}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
              <PafOverviewTab family={family} t={t} onRefresh={refetch} />
            </TabsContent>

            <TabsContent value="members" className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
              <PafMembersSection
                pafId={pafId}
                members={members}
                censusState={family.census_state}
                t={t}
                onRefresh={refetch}
              />
            </TabsContent>

            <TabsContent value="assets" className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
              <PafAssetsSection
                pafId={pafId}
                proposalId={family.proposal_id}
                assets={assets}
                censusState={family.census_state}
                t={t}
                unresolvedFlagged={unresolvedFlagged}
                openJustificationModal={openJustificationModal}
                onRefresh={refetch}
              />
            </TabsContent>

            <TabsContent value="checklist" className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
              <GenericChecklistWorkspace
                moduleCode={MODULE_CODES.PAF_CENSUS}
                checkableType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
                checkableId={family.paf_id}
                title={t('checklist.workspace_title', { defaultMessage: 'PAF Census Clearances & Verification' })}
                description={t('checklist.workspace_desc', {
                  defaultMessage: 'Dynamic verification rules engine validating identity proofs, land dependency, and BPL certifications',
                })}
                readonly={family.census_state === 'PAF_LOCKED' || family.census_state === 'LOCKED'}
                onChanged={() => {
                  refetch()
                  queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
                }}
              />
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Sidebar Column (4 cols) */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          {/* PAF Card Display Preview */}
          <div className="rounded-xl border bg-gradient-to-br from-card via-card to-muted/20 shadow-xs p-5 relative overflow-hidden space-y-4">
            <div className="absolute top-0 right-0 w-36 h-36 bg-primary/5 rounded-full -mr-12 -mt-12 pointer-events-none" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold tracking-tight text-foreground">
                  {card
                    ? t('card.title_active', { defaultMessage: 'PAF Identity Card' })
                    : t('card.title_pending', { defaultMessage: 'PAF Identity Card (Pending)' })}
                </h3>
              </div>
              {card ? (
                <Badge className={card.card_type === 'ORIGINAL' ? 'bg-primary text-primary-foreground text-xs' : 'bg-secondary text-secondary-foreground text-xs'}>
                  {card.card_type} · {card.card_status}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  {t('states.intake_stage', { defaultMessage: 'INTAKE STAGE' })}
                </Badge>
              )}
            </div>

            {card ? (
              <div className="space-y-2 text-xs">
                <p className="font-mono text-xs font-semibold text-primary">
                  {card.card_no}
                </p>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-muted-foreground pt-1">
                  <div>
                    <span>{t('card.version', { defaultMessage: 'Version:' })} </span>
                    <strong className="text-foreground">
                      {family.census_state === 'LOCKED'
                        ? t('card.version_full', { defaultMessage: 'FULL' })
                        : t('card.version_identity', { defaultMessage: 'FIELD' })}
                    </strong>
                  </div>
                  <div>
                    <span>{t('card.members', { defaultMessage: 'Members:' })} </span>
                    <strong className="text-foreground">{members.length}</strong>
                  </div>
                  <div>
                    <span>{t('card.assets', { defaultMessage: 'Assets:' })} </span>
                    <strong className="text-foreground">{assets.length}</strong>
                  </div>
                  <div>
                    <span>{t('card.status', { defaultMessage: 'State:' })} </span>
                    <strong className="text-foreground">{family.census_state}</strong>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t('card.not_issued_desc', {
                  defaultMessage: 'Official Identity Card is generated automatically upon field survey submission and PAN verification.',
                })}
              </p>
            )}

            {/* QR Code and Digital Seal */}
            <div className="flex items-center gap-4 border-t pt-3">
              {qrDataUrl ? (
                <div className="flex flex-col items-center space-y-1 bg-white dark:bg-card p-1.5 rounded-lg border shadow-xs shrink-0">
                  <img src={qrDataUrl} alt="PAF QR Code" className="w-20 h-20" />
                  <span className="text-xs font-mono text-muted-foreground">QR Verification</span>
                </div>
              ) : (
                <div className="w-20 h-20 border border-dashed rounded-lg flex flex-col items-center justify-center text-muted-foreground shrink-0">
                  <QrCodeIcon className="w-5 h-5 opacity-40" />
                  <span className="text-xs mt-0.5">{t('common.pending', { defaultMessage: 'Pending' })}</span>
                </div>
              )}

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 text-foreground font-medium text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                  <span>{t('card.cil_statutory_register', { defaultMessage: 'CIL Statutory Register' })}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-snug">
                  {t('card.statutory_act_notice', { defaultMessage: 'Sec 3(c) CBA Act 1957 & RFCTLARR 2013 R&R.' })}
                </p>
                {family.census_state === 'LOCKED' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCardModalOpen(true)}
                    className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10 w-full mt-1 h-7"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {t('card.print_card_btn', { defaultMessage: 'Print / Download Card' })}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Universal Workflow Action Center (Spine Routing & Unified Dialog) */}
          <GenericWorkflowActionCenter
            entityType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
            entityId={family.paf_id}
            onActionSuccess={() => {
              refetch()
              queryClient.invalidateQueries({ queryKey: ['paf-family-detail', pafId] })
              queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
            }}
          />

          {/* Unified Workflow Timeline & Audit Trail (DEC-40) */}
          <UnifiedWorkflowTimeline
            entityType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
            entityId={family.paf_id}
            moduleCode={MODULE_CODES.PAF}
            defaultOpen={false}
            sortOrder="desc"
            showStepper={false}
          />
        </div>
      </div>

      {/* Officer Justification Dialog for FLAGGED assets */}
      <Dialog open={justificationModalOpen} onOpenChange={setJustificationModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning" />
              {t('modals.justification_title', { defaultMessage: 'Officer Asset Justification' })}
            </DialogTitle>
            <DialogDescription>
              {t('modals.justification_desc', {
                defaultMessage: 'Record formal officer justification for this flagged asset. Required to clear statutory lock blockers.',
              })}
            </DialogDescription>
          </DialogHeader>

          {selectedAsset && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3 rounded-lg bg-muted/40 border space-y-1">
                <div className="font-semibold text-foreground">{selectedAsset.asset_type} ({selectedAsset.asset_class})</div>
                <div className="text-muted-foreground">{t('fields.quantity', { defaultMessage: 'Quantity' })}: {selectedAsset.quantity} {selectedAsset.unit} · {t('fields.plot', { defaultMessage: 'Plot' })}: {selectedAsset.plot_no || '—'}</div>
              </div>

              <div className="space-y-1.5">
                <Label className="font-medium text-foreground">{t('fields.justification_notes', { defaultMessage: 'Officer Justification Notes *' })}</Label>
                <Textarea
                  value={justificationText}
                  onChange={(e) => setJustificationText(e.target.value)}
                  placeholder={t('placeholders.justification_notes', { defaultMessage: 'State ground verification findings, date of inspection, and reasons why discrepancy is resolved...' })}
                  rows={4}
                  className="text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setJustificationModalOpen(false)}>
              {t('actions.cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button
              size="sm"
              disabled={saveJustificationMutation.isPending || !justificationText.trim()}
              onClick={() => {
                if (selectedAsset) {
                  saveJustificationMutation.mutate({
                    assetId: selectedAsset.asset_id,
                    text: justificationText.trim(),
                  })
                }
              }}
            >
              {saveJustificationMutation.isPending ? t('actions.saving', { defaultMessage: 'Saving...' }) : t('actions.save_justification', { defaultMessage: 'Save Justification' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Official CR-80 & A4 Docket Card Modal */}
      <PafCardModal
        open={cardModalOpen}
        onOpenChange={setCardModalOpen}
        family={family}
        card={card}
      />
    </div>
  )
}
