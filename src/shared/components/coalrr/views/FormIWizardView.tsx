'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, WizardShell, DataTable, StateBadge, DocumentUploader } from '@/shared/components/coalrr'
import type { Column, UploadedDoc } from '@/shared/components/coalrr'
import { formatNumber, timeAgo, daysUntil } from '@/lib/utils/formatters'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import {
  FileText, ShieldCheck, MapPin, IndianRupee, CheckCircle2, Clock, AlertCircle, Loader2,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface Claim {
  id: string; claim_code: string; claimant_name: string
  plot_id: string; plot_number: string; mouza: string; land_type: string
  own_share_acres: string; opted_monetary_in_lieu_of_employment: boolean
  state: string; submitted_at: string | null; transparency_window_ends_at: string | null
  daysRemaining: number | null; entry_ts: string
}

async function fetchClaims(): Promise<Claim[]> {
  const r = await fetch('/api/claims')
  if (!r.ok) throw new Error('Failed to load claims')
  return r.json()
}

async function fetchPlots(): Promise<Array<{ id: string; plot_number: string; mouza: string; area_acres: string; land_type: string }>> {
  const r = await fetch('/api/plots')
  if (!r.ok) throw new Error('Failed to load plots')
  return r.json()
}

export function FormIWizardView() {
  const t = useAppTranslation('form_i_wizard')
  const [mode, setMode] = React.useState<'list' | 'wizard'>('list')
  const { data: claims, isLoading } = useQuery({ queryKey: ['claims'], queryFn: fetchClaims })
  const { data: plots } = useQuery({ queryKey: ['plots'], queryFn: fetchPlots })

  if (mode === 'wizard') {
    return <Wizard plots={plots ?? []} onDone={() => setMode('list')} />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('registry_title')}</h2>
          <p className="text-sm text-muted-foreground">{t('registry_subtitle')}</p>
        </div>
        <Button onClick={() => setMode('wizard')} className="bg-brand hover:bg-brand/90">
          <FileText className="h-4 w-4" /> {t('new_claim')}
        </Button>
      </div>

      <SectionCard title={t('submitted_title')} icon={FileText} description={t('submitted_desc')}>
        <DataTable
          loading={isLoading}
          columns={[
            { key: 'claim_code', header: t('col_code'), sortable: true, render: (r) => <span className="font-mono text-xs font-medium">{r.claim_code}</span> },
            { key: 'claimant_name', header: t('col_claimant'), sortable: true, render: (r) => <span className="font-medium">{r.claimant_name}</span> },
            { key: 'plot_number', header: t('col_plot'), render: (r) => <span className="font-mono text-xs">{r.plot_number} · {r.mouza}</span> },
            { key: 'own_share_acres', header: t('col_share'), align: 'right', sortable: true, render: (r) => <span className="tabular-nums">{formatNumber(r.own_share_acres, 4)}</span> },
            { key: 'state', header: t('col_state'), render: (r) => <StateBadge state={r.state} /> },
            { key: 'sla', header: t('col_sla'), align: 'right', render: (r) => {
              if (!r.transparency_window_ends_at) return <span className="text-xs text-muted-foreground">—</span>
              const days = r.daysRemaining ?? 0
              return (
                <Badge variant="outline" className={days < 0 ? 'border-destructive bg-destructive-soft text-destructive-soft-foreground' : days < 5 ? 'border-warning bg-warning-soft text-warning-soft-foreground' : 'border-success bg-success-soft text-success-soft-foreground'}>
                  <Clock className="mr-1 h-2.5 w-2.5" />
                  {days < 0 ? t('expired_ago', { days: -days }) : t('days_left', { days })}
                </Badge>
              )
            } },
          ] as Column<Claim>[]}
          data={claims ?? []}
          getRowId={(r) => r.id}
          pageSize={10}
        />
      </SectionCard>
    </div>
  )
}

function Wizard({ plots, onDone }: { plots: Array<{ id: string; plot_number: string; mouza: string; area_acres: string; land_type: string }>; onDone: () => void }) {
  const t = useAppTranslation('form_i_wizard')
  const qc = useQueryClient()
  const [step, setStep] = React.useState(0)
  const [maxVisited, setMaxVisited] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)
  const [form, setForm] = React.useState({
    aadhaarNumber: '',
    claimant_name: '',
    plot_id: '',
    own_share_acres: '',
    opted_monetary_in_lieu_of_employment: false,
    bank_account_number: '',
    bank_ifsc: '',
  })
  const [otpRequested, setOtpRequested] = React.useState(false)
  const [otpVerified, setOtpVerified] = React.useState(false)
  const [otp, setOtp] = React.useState('')
  const [uploadedDocs, setUploadedDocs] = React.useState<Record<string, UploadedDoc[]>>({})

  const steps = [
    { key: 'identity', title: t('step_identity'), description: t('step_identity_desc'), icon: ShieldCheck },
    { key: 'plot', title: t('step_plot'), description: t('step_plot_desc'), icon: MapPin },
    { key: 'share', title: t('step_share'), description: t('step_share_desc'), icon: IndianRupee },
    { key: 'docs', title: t('step_docs'), description: t('step_docs_desc'), icon: FileText },
    { key: 'review', title: t('step_review'), description: t('step_review_desc'), icon: CheckCircle2 },
  ]

  const selectedPlot = plots.find((p) => p.id === form.plot_id)

  const onStepChange = (next: number) => {
    setStep(next)
    setMaxVisited((m) => Math.max(m, next))
    // Per-step save simulation (spec §1.2.2 point 4 — durable step writes)
    toast.info(t('step_auto_saved'), { description: t('draft_persisted', { step: next + 1 }) })
  }

  const submit = useMutation({
    mutationFn: async () => {
      setSubmitting(true)
      const r = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Submission failed')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('claim_submitted', { code: data.claim_code }), {
        description: t('window_ends_on', { date: new Date(data.transparency_window_ends_at).toLocaleDateString('en-IN') }),
      })
      qc.invalidateQueries({ queryKey: ['claims'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      onDone()
    },
    onError: (e: Error) => toast.error(t('submission_failed'), { description: e.message }),
    onSettled: () => setSubmitting(false),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('wizard_title')}</h2>
          <p className="text-sm text-muted-foreground">{t('wizard_subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDone}>← {t('back_to_list')}</Button>
      </div>

      <WizardShell
        steps={steps}
        currentStep={step}
        onStepChange={onStepChange}
        maxVisitedStep={maxVisited}
        onSubmit={() => submit.mutate()}
        submitting={submitting}
        submitLabel={t('submit_claim')}
      >
        {step === 0 && (
          <div className="space-y-4">
            <Alert className="border-warning bg-warning-soft dark:bg-warning-soft">
              <AlertCircle className="h-4 w-4 text-warning" />
              <AlertDescription className="text-warning-soft-foreground dark:text-warning-soft-foreground">
                <strong>{t('defense_title')}:</strong> {t('defense_desc')}
              </AlertDescription>
            </Alert>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('aadhaar_number')} hint={t('aadhaar_hint')}>
                <Input
                  value={form.aadhaarNumber}
                  onChange={(e) => setForm({ ...form, aadhaarNumber: e.target.value.replace(/[^0-9-]/g, '').slice(0, 14) })}
                  placeholder="1234-5678-9012"
                  maxLength={14}
                />
              </Field>
              <Field label={t('claimant_name')}>
                <Input value={form.claimant_name} onChange={(e) => setForm({ ...form, claimant_name: e.target.value })} placeholder={t('full_name_ph')} />
              </Field>
            </div>
            <div className="rounded-lg border border-border/60 bg-muted/20 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{t('otp_verification')}</p>
                  <p className="text-xs text-muted-foreground">{t('uidai_hint')}</p>
                </div>
                {!otpVerified ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setOtpRequested(true)
                      toast.success(t('otp_sent'), { description: t('otp_demo_hint') })
                    }}
                    disabled={otpRequested || form.aadhaarNumber.length < 12}
                  >
                    {otpRequested ? t('resend_30s') : t('request_otp')}
                  </Button>
                ) : (
                  <Badge className="gap-1 bg-success-soft text-success-soft-foreground hover:bg-success-soft">
                    <CheckCircle2 className="h-3 w-3" /> {t('verified')}
                  </Badge>
                )}
              </div>
              {otpRequested && !otpVerified && (
                <div className="mt-3 flex items-center gap-2">
                  <Input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={t('otp_placeholder')} className="max-w-[160px] font-mono" />
                  <Button size="sm" onClick={() => { setOtpVerified(true); toast.success(t('otp_verified')) }} disabled={otp.length !== 6}>
                    {t('verify')}
                  </Button>
                </div>
              )}
            </div>
            {!otpVerified && (
              <p className="flex items-center gap-1.5 text-xs text-brand-foreground-strong">
                <AlertCircle className="h-3 w-3" /> {t('otp_required')}
              </p>
            )}
            <Button onClick={() => onStepChange(1)} disabled={!otpVerified || !form.claimant_name}>{t('next_plot')}</Button>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <Field label={t('select_plot')} hint={t('select_plot_hint')}>
              <select
                value={form.plot_id}
                onChange={(e) => {
                  const plot = plots.find((p) => p.id === e.target.value)
                  setForm({ ...form, plot_id: e.target.value, own_share_acres: plot ? plot.area_acres : '' })
                }}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
              >
                <option value="">{t('select_a_plot')}</option>
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>{p.plot_number} · {p.mouza} · {p.land_type} · {formatNumber(p.area_acres, 4)} ac</option>
                ))}
              </select>
            </Field>
            {selectedPlot && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <InfoTile label={t('tile_plot')} value={selectedPlot.plot_number} />
                <InfoTile label={t('tile_mouza')} value={selectedPlot.mouza} />
                <InfoTile label={t('tile_land_type')} value={selectedPlot.land_type} />
                <InfoTile label={t('tile_total_area')} value={`${formatNumber(selectedPlot.area_acres, 4)} ${t('unit_ac')}`} />
              </div>
            )}
            <Button onClick={() => onStepChange(2)} disabled={!form.plot_id}>{t('next_share_bank')}</Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('own_share')} hint={t('own_share_hint')}>
                <Input type="number" step="0.0001" value={form.own_share_acres} onChange={(e) => setForm({ ...form, own_share_acres: e.target.value })} />
              </Field>
              <Field label={t('opt_monetary')}>
                <div className="flex h-9 items-center gap-2">
                  <input
                    type="checkbox"
                    id="optEmp"
                    checked={form.opted_monetary_in_lieu_of_employment}
                    onChange={(e) => setForm({ ...form, opted_monetary_in_lieu_of_employment: e.target.checked })}
                    className="h-4 w-4 rounded border-border"
                  />
                  <Label htmlFor="optEmp" className="text-sm">{t('opt_yes_cash')}</Label>
                </div>
              </Field>
              <Field label={t('bank_account')}>
                <Input value={form.bank_account_number} onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })} placeholder="SBIN0001234" />
              </Field>
              <Field label={t('ifsc_code')}>
                <Input value={form.bank_ifsc} onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value.toUpperCase() })} placeholder="SBIN0001234" maxLength={11} />
              </Field>
            </div>
            <Button onClick={() => onStepChange(3)} disabled={!form.own_share_acres || !form.bank_account_number}>{t('next_documents')}</Button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Alert className="border-info bg-info-soft dark:bg-info-soft">
              <ShieldCheck className="h-4 w-4 text-info" />
              <AlertDescription className="text-info-soft-foreground dark:text-info-soft-foreground">
                {t('layer_notice')}
              </AlertDescription>
            </Alert>
            <div className="grid gap-4 sm:grid-cols-2">
              <DocumentUploader
                checklist_item_key="MAG_AFFIDAVIT"
                label={t('doc_affidavit')}
                documents={uploadedDocs.MAG_AFFIDAVIT ?? []}
                onChange={(docs) => {
                  const newDocs = Array.isArray(docs) ? docs : [docs];
                  setUploadedDocs((prev) => ({
                    ...prev,
                    MAG_AFFIDAVIT: [...(prev.MAG_AFFIDAVIT ?? []), ...newDocs],
                  }))
                }}
                onRemove={(doc) => setUploadedDocs((prev) => ({ ...prev, MAG_AFFIDAVIT: (prev.MAG_AFFIDAVIT ?? []).filter((d) => d.file_name !== doc.file_name) }))}
              />
              <DocumentUploader
                checklist_item_key="LINK_DEED"
                label={t('doc_link_deed')}
                documents={uploadedDocs.LINK_DEED ?? []}
                onChange={(docs) => {
                  const newDocs = Array.isArray(docs) ? docs : [docs];
                  setUploadedDocs((prev) => ({
                    ...prev,
                    LINK_DEED: [...(prev.LINK_DEED ?? []), ...newDocs],
                  }))
                }}
                onRemove={(doc) => setUploadedDocs((prev) => ({ ...prev, LINK_DEED: (prev.LINK_DEED ?? []).filter((d) => d.file_name !== doc.file_name) }))}
              />
            </div>
            <Button onClick={() => onStepChange(4)} disabled={(uploadedDocs.MAG_AFFIDAVIT?.length ?? 0) === 0}>{t('next_review')}</Button>
          </div>
        )}

        {step === 5 - 1 && (
          <div className="space-y-4">
            <Alert className="border-destructive bg-destructive-soft dark:bg-destructive-soft">
              <AlertCircle className="h-4 w-4 text-destructive" />
              <AlertDescription className="text-destructive-soft-foreground dark:text-destructive-soft-foreground">
                <strong>{t('final_submit_title')}</strong> {t('final_submit_desc')}
              </AlertDescription>
            </Alert>
            <div className="rounded-lg border border-border/60 bg-card p-4">
              <p className="mb-3 text-sm font-medium">{t('claim_summary')}</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">{t('sum_claimant')}</dt><dd className="font-medium">{form.claimant_name}</dd>
                <dt className="text-muted-foreground">{t('sum_plot')}</dt><dd className="font-mono text-xs">{selectedPlot?.plot_number} · {selectedPlot?.mouza}</dd>
                <dt className="text-muted-foreground">{t('sum_own_share')}</dt><dd className="font-medium tabular-nums">{formatNumber(form.own_share_acres, 4)} {t('unit_acres')}</dd>
                <dt className="text-muted-foreground">{t('sum_bank')}</dt><dd className="font-mono text-xs">{form.bank_account_number} · {form.bank_ifsc}</dd>
                <dt className="text-muted-foreground">{t('sum_employment')}</dt><dd>{form.opted_monetary_in_lieu_of_employment ? t('yes_cash') : t('no_job')}</dd>
                <dt className="text-muted-foreground">{t('sum_documents')}</dt><dd>{Object.values(uploadedDocs).flat().length} {t('uploaded_count')}</dd>
              </dl>
            </div>
            {submitting && (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-warning-soft px-3 py-6 text-warning dark:bg-warning-soft/30">
                <Loader2 className="h-5 w-5 animate-spin" />
                {t('submitting_msg')}
              </div>
            )}
          </div>
        )}
      </WizardShell>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground/70">{hint}</p>}
    </div>
  )
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 p-2.5">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}

export default FormIWizardView
