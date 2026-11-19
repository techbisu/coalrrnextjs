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
} from 'lucide-react'

import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Badge } from '@/shared/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { StateBadge, CollapsibleSectionCard } from '@/shared/components/coalrr'
import { ProcessActionCenter, type AvailableTransition } from '@/shared/components/coalrr/ProcessActionCenter'
import { GenericWorkflowActionCenter, UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr/file-manager/EntityFileManagerTrigger'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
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

  // State for Justification Modal
  const [justificationModalOpen, setJustificationModalOpen] = useState(false)
  const [cardModalOpen, setCardModalOpen] = useState(false)
  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = useState(false)
  const [routingAction, setRoutingAction] = useState<'FORWARD' | 'RETURN'>('FORWARD')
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
      }
    } catch (err: any) {
      toast.error(err.message || t('errors.workflow_transition_failed', { defaultMessage: 'Workflow transition failed' }))
    }
  }

  // 3. Asset Justification Submission
  const saveJustificationMutation = useMutation({
    mutationFn: async ({ assetId, text }: { assetId: string; text: string }) => {
      const res = await fetch(`/api/paf/family/${pafId}/assets/${assetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ justification: text }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || t('errors.save_justification_failed', { defaultMessage: 'Failed to save justification' }))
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
      <div className="container py-12 max-w-7xl mx-auto flex flex-col items-center justify-center space-y-4 min-h-[400px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
        <p className="text-sm text-muted-foreground">{t('pages.loading_family', { defaultMessage: 'Loading PAF family record...' })}</p>
      </div>
    )
  }

  if (isError || !family) {
    return (
      <div className="container py-12 max-w-7xl mx-auto space-y-6">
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
  const bank = family.socioeconomic?.bank_details || {}
  const card = family.card || null

  // Guard check: any FLAGGED asset lacking justification
  const unresolvedFlagged = assets.some(
    (a: any) => a.freeze_status === 'FLAGGED' && (!a.justification || a.justification.trim() === '')
  )

  // Configure Available Transitions
  const transitions: AvailableTransition[] = []
  if (family.census_state === 'INTAKE') {
    transitions.push({
      name: 'SUBMIT',
      label: t('actions.submit_field_survey', { defaultMessage: 'Submit for Field Survey' }),
      role: 'field_officer',
    })
  } else if (family.census_state === 'FIELDSURVEY') {
    transitions.push({
      name: 'VERIFY_PAN',
      label: t('actions.verify_pan', { defaultMessage: 'Verify PAN & Authenticate' }),
      role: 'area_officer',
    })
  } else if (family.census_state === 'VERIFICATION') {
    transitions.push({
      name: 'LOCK_CENSUS',
      label: t('actions.lock_census', { defaultMessage: 'Lock Census Register (Final)' }),
      role: 'area_gm',
      guardFailed: !family.pan_verified
        ? { reason: t('guards.pan_unverified', { defaultMessage: 'PAN must be verified by officer' }) }
        : unresolvedFlagged
        ? { reason: t('guards.flagged_unjustified', { defaultMessage: 'Flagged satellite freeze assets require officer justification' }) }
        : null,
    })
  }

  return (
    <div className="container py-6 max-w-7xl mx-auto space-y-8">
      {/* 1. Header with Breadcrumb, Family Head, PAN, Category, StateBadge */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <BackButton onClick={() => router.push('/paf-census')}>
            {t('pages.back_to_register', { defaultMessage: 'Back to Registry' })}
          </BackButton>

          {family.census_state !== 'LOCKED' && (
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href={`/paf-census/${proposalId}/new?pafId=${pafId}`}>
                <Edit className="w-3.5 h-3.5" /> {t('actions.edit_census', { defaultMessage: 'Edit Census' })}
              </Link>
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
            </div>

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
              {family.aadhaar_last4 && (
                <>
                  <span>•</span>
                  <span>
                    {t('fields.aadhaar', { defaultMessage: 'Aadhaar:' })}{' '}
                    <strong className="font-mono text-foreground">••••••••{family.aadhaar_last4}</strong>
                  </span>
                </>
              )}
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

      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="col-span-3 space-y-8">
          {/* 3. PAF Card Display Component */}
          <div className="rounded-xl border bg-gradient-to-br from-card via-card to-muted/20 shadow-sm p-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-48 h-48 bg-primary/5 rounded-full -mr-16 -mt-16 pointer-events-none" />
            
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-3 max-w-xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <CreditCard className="w-5 h-5 text-primary" />
                  <h3 className="text-base font-bold tracking-tight text-foreground">
                    {card ? t('card.title_active', { defaultMessage: 'Project Affected Family (PAF) Card' }) : t('card.title_pending', { defaultMessage: 'PAF Identity Card (Pending Verification)' })}
                  </h3>
                  {card ? (
                    <Badge className={card.card_type === 'ORIGINAL' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'}>
                      {card.card_type} · {card.card_status}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      {t('states.intake_stage', { defaultMessage: 'INTAKE STAGE' })}
                    </Badge>
                  )}
                  {family.census_state === 'LOCKED' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCardModalOpen(true)}
                      className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10 ml-auto"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {t('card.print_card_btn', { defaultMessage: 'Print / Download Card' })}
                    </Button>
                  )}
                </div>

                {card ? (
                  <div className="space-y-1.5 text-sm">
                    <p className="font-mono text-xs font-semibold text-primary">
                      {card.card_no}
                    </p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1">
                      <div>
                        <span>{t('card.version', { defaultMessage: 'Version:' })} </span>
                        <strong className="text-foreground">{family.census_state === 'LOCKED' ? t('card.version_full', { defaultMessage: 'FULL (Final)' }) : t('card.version_identity', { defaultMessage: 'IDENTITY (Field)' })}</strong>
                      </div>
                      <div>
                        <span>{t('card.head_name', { defaultMessage: 'Family Head:' })} </span>
                        <strong className="text-foreground">{family.family_head_name}</strong>
                      </div>
                      <div>
                        <span>{t('card.verified_members', { defaultMessage: 'Members:' })} </span>
                        <strong className="text-foreground">{members.length}</strong>
                      </div>
                      <div>
                        <span>{t('card.assets_verified', { defaultMessage: 'Assets:' })} </span>
                        <strong className="text-foreground">{assets.length}</strong>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {t('card.not_issued_desc', { defaultMessage: 'Official Identity Card is generated automatically upon field survey submission and PAN verification. Final FULL card is locked at census completion.' })}
                  </p>
                )}
              </div>

              {/* QR Code and Digital Verification Seal */}
              <div className="flex items-center gap-4 border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-6">
                {qrDataUrl ? (
                  <div className="flex flex-col items-center space-y-1 bg-white dark:bg-card p-2 rounded-lg border shadow-sm">
                    <img src={qrDataUrl} alt="PAF QR Code" className="w-24 h-24" />
                    <span className="text-xs font-mono text-muted-foreground">{t('card.qr_verification', { defaultMessage: 'QR Verification' })}</span>
                  </div>
                ) : (
                  <div className="w-24 h-24 border border-dashed rounded-lg flex flex-col items-center justify-center text-muted-foreground">
                    <QrCodeIcon className="w-6 h-6 opacity-40" />
                    <span className="text-xs mt-1">{t('common.pending', { defaultMessage: 'Pending' })}</span>
                  </div>
                )}

                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 text-foreground font-medium">
                    <ShieldCheck className="w-4 h-4 text-success" />
                    <span>{t('card.cil_statutory_register', { defaultMessage: 'Coal India Statutory Register' })}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('card.statutory_act_notice', { defaultMessage: 'Sec 3(c) CBA Act 1957 & RFCTLARR 2013 Resettlement & Rehabilitation.' })}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Family Members Table (CollapsibleSectionCard) */}
          <CollapsibleSectionCard
            title={t('step2.title', { defaultMessage: 'Family Members' })}
            subtitle={t('step2.desc_detail', { defaultMessage: 'Household members registered under this Project Affected Family' })}
            badge={<Badge variant="secondary" className="text-xs">{members.length} {t('registry.members', { defaultMessage: 'Members' })}</Badge>}
            icon={Users}
            defaultOpen={true}
          >
            {members.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">{t('step2.no_members', { defaultMessage: 'No family members recorded.' })}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/40 border-b text-muted-foreground font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">{t('fields.member_name', { defaultMessage: 'Name' })}</th>
                      <th className="py-2.5 px-3">{t('fields.relation', { defaultMessage: 'Relation' })}</th>
                      <th className="py-2.5 px-3">{t('fields.age', { defaultMessage: 'Age' })}</th>
                      <th className="py-2.5 px-3">{t('fields.gender', { defaultMessage: 'Gender' })}</th>
                      <th className="py-2.5 px-3">{t('fields.is_dependent', { defaultMessage: 'Dependency' })}</th>
                      <th className="py-2.5 px-3">{t('fields.pan', { defaultMessage: 'PAN' })}</th>
                      <th className="py-2.5 px-3">{t('fields.aadhaar', { defaultMessage: 'Aadhaar' })}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {members.map((m: any, idx: number) => (
                      <tr key={m.member_id || idx} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-medium text-foreground">{m.member_name}</td>
                        <td className="py-2.5 px-3">
                          <Badge variant="outline" className="text-xs font-normal">
                            {t(`relations.${m.relation}`, { defaultMessage: m.relation })}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3">{m.age != null ? `${m.age} ${t('fields.years', { defaultMessage: 'yrs' })}` : '—'}</td>
                        <td className="py-2.5 px-3">{m.gender || '—'}</td>
                        <td className="py-2.5 px-3">
                          {m.is_dependent ? (
                            <Badge className="bg-info-soft text-info dark:bg-info-soft dark:text-info-soft-foreground border-info text-xs ">
                              {t('fields.dependent', { defaultMessage: 'Dependent' })}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs">
                              {t('fields.independent', { defaultMessage: 'Independent' })}
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          {m.pan_last4 ? `••••••••${m.pan_last4}` : (m.age != null && m.age < 18 ? <span className="text-muted-foreground italic">{t('fields.child_exempt', { defaultMessage: 'Exempt (Child)' })}</span> : '—')}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">
                          {m.aadhaar_last4 ? `••••••••${m.aadhaar_last4}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CollapsibleSectionCard>

          {/* 5. Assets with Freeze Status Badges, GPS Pin, & Officer Justification Dialog */}
          <CollapsibleSectionCard
            title={t('step3.title', { defaultMessage: 'Registered Assets & Structures' })}
            subtitle={t('step3.desc_detail', { defaultMessage: 'Physical structures, trees, crops, and water sources subject to satellite freeze verification' })}
            badge={<Badge variant="secondary" className="text-xs">{assets.length} {t('registry.assets', { defaultMessage: 'Assets' })}</Badge>}
            icon={Layers}
            defaultOpen={true}
          >
            {assets.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">{t('step3.no_assets', { defaultMessage: 'No assets registered for this family.' })}</p>
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/40 border-b text-muted-foreground font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{t('fields.asset_class', { defaultMessage: 'Class' })}</th>
                        <th className="py-2.5 px-3">{t('fields.asset_type', { defaultMessage: 'Type & Description' })}</th>
                        <th className="py-2.5 px-3">{t('fields.quantity', { defaultMessage: 'Quantity' })}</th>
                        <th className="py-2.5 px-3">{t('fields.location', { defaultMessage: 'Plot / Location' })}</th>
                        <th className="py-2.5 px-3">{t('fields.structure_dims', { defaultMessage: 'Dimensions & GPS' })}</th>
                        <th className="py-2.5 px-3">{t('fields.freeze_status', { defaultMessage: 'Freeze Status' })}</th>
                        <th className="py-2.5 px-3 text-right">{t('fields.actions', { defaultMessage: 'Officer Action' })}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {assets.map((a: any) => {
                        const isFlagged = a.freeze_status === 'FLAGGED'
                        const hasJustification = Boolean(a.justification && a.justification.trim() !== '')
                        const geo = a.geometry || {}
                        const dims = a.dimensions || {}

                        return (
                          <tr key={a.asset_id} className={`hover:bg-muted/20 transition-colors ${isFlagged && !hasJustification ? 'bg-destructive/5' : ''}`}>
                            <td className="py-2.5 px-3 font-semibold text-foreground">
                              <Badge variant="outline" className="text-xs">
                                {a.asset_class}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium">{a.asset_type}</div>
                              {a.description && <div className="text-xs text-muted-foreground truncate max-w-xs">{a.description}</div>}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {a.quantity} {a.unit}
                            </td>
                            <td className="py-2.5 px-3">
                              {a.plot_no ? `${t('fields.plot', { defaultMessage: 'Plot' })} ${a.plot_no}` : '—'}
                              {a.mouza_lgd ? ` (LGD: ${a.mouza_lgd})` : ''}
                            </td>
                            <td className="py-2.5 px-3">
                              {a.asset_class === 'STRUCTURE' ? (
                                <div className="space-y-1">
                                  {(dims.length_ft || dims.width_ft) && (
                                    <div className="flex items-center gap-1 font-mono text-xs ">
                                      <Ruler className="w-3 h-3 text-primary" />
                                      <span>{dims.length_ft || '—'} × {dims.width_ft || '—'} ft</span>
                                      {dims.plinth_area_sqft && <span className="text-muted-foreground">({dims.plinth_area_sqft} {t('fields.sqft', { defaultMessage: 'sqft' })})</span>}
                                    </div>
                                  )}
                                  {(geo.lat != null && geo.lng != null) ? (
                                    <div className="flex items-center gap-1 font-mono text-xs text-primary">
                                      <MapPin className="w-3 h-3 text-destructive" />
                                      <span>{Number(geo.lat).toFixed(4)}°N, {Number(geo.lng).toFixed(4)}°E</span>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground italic text-xs ">{t('fields.no_gps_recorded', { defaultMessage: 'No GPS recorded' })}</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="space-y-1">
                                {a.freeze_status === 'MATCH' && (
                                  <Badge className="bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground border-success text-xs ">
                                    {t('freeze.match', { defaultMessage: 'MATCH' })}
                                  </Badge>
                                )}
                                {a.freeze_status === 'FLAGGED' && (
                                  <Badge className="bg-destructive/10 text-destructive border-destructive/30 text-xs gap-1">
                                    <AlertTriangle className="w-3 h-3" /> {t('freeze.flagged', { defaultMessage: 'FLAGGED' })}
                                  </Badge>
                                )}
                                {a.freeze_status === 'EXEMPT' && (
                                  <Badge className="bg-info-soft text-info dark:bg-info-soft dark:text-info-soft-foreground border-info text-xs ">
                                    {t('freeze.exempt', { defaultMessage: 'EXEMPT' })}
                                  </Badge>
                                )}
                                {(!a.freeze_status || a.freeze_status === 'PENDING') && (
                                  <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground border-warning text-xs ">
                                    {t('freeze.pending', { defaultMessage: 'PENDING' })}
                                  </Badge>
                                )}

                                {/* Show justification snippet if exists */}
                                {a.justification && (
                                  <p className="text-xs text-muted-foreground italic truncate max-w-xs" title={a.justification}>
                                    &ldquo;{a.justification}&rdquo;
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {a.asset_class === 'STRUCTURE' && (
                                  <EntityFileManagerTrigger
                                    entityType={PAF_FILE_ENTITY_TYPES.ASSET}
                                    entityId={a.asset_id}
                                    label={t('fields.photos', { defaultMessage: 'Photos' })}
                                    size="sm"
                                    className="h-7 text-xs px-2"
                                  />
                                )}
                                {isFlagged && (
                                  <Button
                                    variant={hasJustification ? 'outline' : 'destructive'}
                                    size="sm"
                                    className="h-7 text-xs px-2.5"
                                    onClick={() => openJustificationModal(a)}
                                  >
                                    {hasJustification ? t('actions.edit_justification', { defaultMessage: 'Edit Note' }) : t('actions.add_justification', { defaultMessage: 'Justify' })}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {unresolvedFlagged && (
                  <div className="flex items-center gap-2 p-3 rounded-lg border border-warning bg-warning-soft dark:bg-warning-soft/40 text-warning-soft-foreground dark:text-warning-soft-foreground text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {t('warnings.flagged_assets_block_lock', {
                        defaultMessage: 'One or more assets are FLAGGED in satellite freeze diff. An Area Officer must record formal justification notes before this census record can be locked.',
                      })}
                    </span>
                  </div>
                )}
              </div>
            )}
          </CollapsibleSectionCard>

          {/* 6. Bank Account Display Card */}
          <CollapsibleSectionCard
            title={t('step1.bank_details_title', { defaultMessage: 'Bank Account Details' })}
            subtitle={t('step1.bank_details_desc', { defaultMessage: 'Primary bank account for compensation & direct benefit transfers' })}
            badge={<Badge variant="outline" className="text-xs bg-muted">{t('bank.dbt_badge', { defaultMessage: 'DIRECT BENEFIT TRANSFER' })}</Badge>}
            icon={Landmark}
            defaultOpen={true}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div className="p-3.5 rounded-lg border bg-card space-y-1">
                <span className="text-muted-foreground">{t('fields.bank_name', { defaultMessage: 'Bank Name' })}</span>
                <p className="font-semibold text-foreground text-sm">{bank.bank_name || family.bank_name || t('common.not_provided', { defaultMessage: 'Not Provided' })}</p>
              </div>

              <div className="p-3.5 rounded-lg border bg-card space-y-1">
                <span className="text-muted-foreground">{t('fields.account_number', { defaultMessage: 'Account Number' })}</span>
                <p className="font-mono font-semibold text-foreground text-sm">
                  {bank.account_number || family.account_number
                    ? (String(bank.account_number || family.account_number).includes('•')
                        ? (bank.account_number || family.account_number)
                        : `••••••••${String(bank.account_number || family.account_number).slice(-4)}`)
                    : '—'}
                </p>
              </div>

              <div className="p-3.5 rounded-lg border bg-card space-y-1">
                <span className="text-muted-foreground">{t('fields.ifsc_code', { defaultMessage: 'IFSC Code' })}</span>
                <p className="font-mono font-semibold text-foreground text-sm">{bank.ifsc_code || family.ifsc_code || '—'}</p>
              </div>

              <div className="p-3.5 rounded-lg border bg-card space-y-1">
                <span className="text-muted-foreground">{t('fields.account_type', { defaultMessage: 'Account Type' })}</span>
                <p className="font-medium text-foreground text-sm">{bank.account_type || family.account_type || 'SAVINGS'}</p>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t flex items-center justify-between">
              <div className="text-xs text-muted-foreground">
                {t('fields.branch_name', { defaultMessage: 'Branch:' })} <strong>{bank.branch_name || family.branch_name || '—'}</strong>
              </div>
              <EntityFileManagerTrigger
                entityType={PAF_FILE_ENTITY_TYPES.FAMILY}
                entityId={pafId}
                label={t('step1.upload_passbook', { defaultMessage: 'Passbook / Cheque Scan' })}
                size="sm"
              />
            </div>
          </CollapsibleSectionCard>

          {/* 7. Statutory Checklist & Clearances */}
          <CollapsibleSectionCard
            title={t('checklist.title', { defaultMessage: 'Statutory Intake & Census Checklist' })}
            subtitle={t('checklist.subtitle', { defaultMessage: 'Mandatory documentation and verification gates required prior to census locking' })}
            badge={<Badge variant="outline" className="text-xs bg-muted">{t('checklist.m6_badge', { defaultMessage: 'M6 CENSUS CLEARANCES' })}</Badge>}
            icon={FileCheck}
            defaultOpen={true}
          >
            <GenericChecklistWorkspace
              moduleCode={MODULE_CODES.PAF_CENSUS}
              checkableType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
              checkableId={family.paf_id}
              title={t('checklist.workspace_title', { defaultMessage: 'PAF Census Clearances & Verification' })}
              description={t('checklist.workspace_desc', { defaultMessage: 'Dynamic verification rules engine validating identity proofs, land dependency, and BPL certifications' })}
              readonly={family.census_state === 'PAF_LOCKED' || family.census_state === 'LOCKED'}
              onChanged={() => {
                refetch()
                queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
              }}
            />
          </CollapsibleSectionCard>
        </div>

        <div className="col-span-1 space-y-8">
          {/* 2. Universal Workflow Action Center (Spine Routing & Unified Dialog) */}
          <GenericWorkflowActionCenter
            entityType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
            entityId={family.paf_id}
            onActionSuccess={() => {
              refetch()
              queryClient.invalidateQueries({ queryKey: ['paf-family-detail', pafId] })
              queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
            }}
          />

          {/* Process Action Center: Area Officer Workflow Transitions */}
          <ProcessActionCenter
            entityId={family.paf_id}
            entityCode={family.paf_id}
            entityTypeLabel="PAF Census Registration"
            currentStage={family.census_state}
            userRole="area_officer"
            availableTransitions={transitions}
            onAction={(action) => {
              if (action === 'VIEW_CARD') {
                setCardModalOpen(true)
              } else if (action === 'RETURN' || action.includes('RETURN')) {
                setRoutingAction('RETURN')
                setIsRoutingDialogOpen(true)
              } else {
                setRoutingAction('FORWARD')
                setIsRoutingDialogOpen(true)
              }
            }}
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
                <label className="font-medium text-foreground">{t('fields.justification_notes', { defaultMessage: 'Officer Justification Notes *' })}</label>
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

      {/* Universal Routing Action Dialog */}
      <UnifiedRoutingActionDialog
        open={isRoutingDialogOpen}
        onOpenChange={setIsRoutingDialogOpen}
        entityType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
        entityId={family.paf_id}
        defaultAction={routingAction}
        onSuccess={() => {
          refetch()
          queryClient.invalidateQueries({ queryKey: ['paf-family-detail', pafId] })
          queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
        }}
      />
    </div>
  )
}
