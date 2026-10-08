'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Landmark, FileText, LogOut, ShieldCheck, Loader2, Sprout,
  Plus, ChevronRight, AlertCircle, CheckCircle2, Clock, HelpCircle,
  Briefcase, Users, BarChart3, ArrowRight, ArrowLeft, Info, User, MapPin,
  FilePlus2, BookOpen, Phone, RefreshCw, Star, Eye
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'

interface CapabilityClaim {
  id: string
  claim_code: string
  state: string
  submitted_at: string | null
  form_v_eligible: boolean
  ecl_approval_status: string | null
  bank_name?: string | null
  bank_branch?: string | null
  bank_account_number?: string | null
  bank_ifsc?: string | null
  plots: {
    id: string
    plot_no: string | null
    khatian_no: string | null
    own_share_acres: string
    opted_monetary: boolean
    title_approval_status: string
  }[]
}

interface Capabilities {
  land_owner_id: string | null
  kyc_status: string
  claims: CapabilityClaim[]
  share_register_entries: { share_reg_id: string; share_status: string }[]
  already_employed: boolean
}

const CLAIM_STATE_META: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  DRAFT:         { label: 'Draft',            color: 'bg-slate-100 text-slate-700 border-slate-200',       icon: <Clock className="h-3.5 w-3.5" /> },
  SUBMITTED:     { label: 'Submitted',        color: 'bg-blue-50 text-blue-700 border-blue-200',           icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  UNDER_REVIEW:  { label: 'Under Review',     color: 'bg-amber-50 text-amber-700 border-amber-200',        icon: <Clock className="h-3.5 w-3.5" /> },
  APPROVED:      { label: 'Approved',         color: 'bg-emerald-50 text-emerald-700 border-emerald-200',  icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  REJECTED:      { label: 'Rejected',         color: 'bg-red-50 text-red-700 border-red-200',              icon: <AlertCircle className="h-3.5 w-3.5" /> },
  PAID:          { label: 'Paid',             color: 'bg-purple-50 text-purple-700 border-purple-200',     icon: <Star className="h-3.5 w-3.5" /> },
}

export function CitizenDashboard({
  fullName,
  panLast4,
  kycStatus,
}: {
  fullName: string
  panLast4: string
  kycStatus: string
}) {
  const router = useRouter()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [loading, setLoading] = useState(true)
  const [showFormI, setShowFormI] = useState(false)

  const loadCaps = () => {
    setLoading(true)
    fetch('/api/citizen/capabilities')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))
      .then((d) => setCaps(d.capabilities))
      .catch(() => toast.error('Failed to load your entitlements'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadCaps() }, [])

  async function logout() {
    await fetch('/api/citizen/auth/logout', { method: 'POST' })
    window.location.href = '/'
  }

  const claims = caps?.claims ?? []
  const shareEntries = caps?.share_register_entries ?? []
  const isKycVerified = kycStatus === 'VERIFIED'
  const hasLandOwner = Boolean(caps?.land_owner_id)

  if (showFormI) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-background to-emerald-50/30 dark:from-slate-950 dark:via-background dark:to-emerald-950/20">
        <header className="sticky top-0 z-10 border-b border-border/60 bg-card/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowFormI(false)
                  loadCaps()
                }}
                className="gap-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Citizen Overview
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-xs border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300">
                Form-I Statutory Management
              </Badge>
              <Button variant="ghost" size="sm" onClick={logout} className="text-muted-foreground gap-1.5 text-xs">
                <LogOut className="h-4 w-4" /> Logout
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6">
          <FormIWizardView />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-background to-emerald-50/30 dark:from-slate-950 dark:via-background dark:to-emerald-950/20">

      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-border/60 bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20 overflow-hidden shrink-0">
              <img src="/logo.svg" alt="COALRR" className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight">{fullName || 'Citizen'}</p>
              <p className="text-xs text-muted-foreground leading-tight">
                {panLast4 ? `PAN •••• ${panLast4}` : 'KYC Pending'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={loadCaps} className="text-muted-foreground h-8 w-8 p-0">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={logout} className="text-muted-foreground gap-1.5 text-xs">
              <LogOut className="h-4 w-4" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">

        {/* Status bar */}
        <div className="flex flex-wrap gap-2">
          <div className={cn(
            'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium',
            isKycVerified
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300'
          )}>
            <ShieldCheck className="h-4 w-4" />
            KYC: <span className="font-bold">{kycStatus}</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <Landmark className="h-4 w-4 text-muted-foreground" />
            Share register entries: <span className="font-semibold ml-1">{loading ? '…' : shareEntries.length}</span>
          </div>
          {hasLandOwner && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300">
              <MapPin className="h-4 w-4" />
              Land record linked
            </div>
          )}
          {caps?.already_employed && (
            <div className="flex items-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs text-purple-700 dark:border-purple-900 dark:bg-purple-950 dark:text-purple-300">
              <Briefcase className="h-4 w-4" />
              Employment: Active
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
            <p className="text-sm text-muted-foreground">Loading your entitlements…</p>
          </div>
        ) : (
          <>
            {/* KYC Upgrade Banner */}
            {!isKycVerified && (
              <div className="rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-50 to-orange-50 p-5 dark:border-amber-800/60 dark:from-amber-950/40 dark:to-orange-950/40">
                <div className="flex items-start gap-4">
                  <div className="rounded-xl bg-amber-100 p-2.5 dark:bg-amber-900/40 shrink-0">
                    <AlertCircle className="h-6 w-6 text-amber-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Complete Your KYC Verification</h3>
                    <p className="mt-1 text-xs text-amber-700/90 dark:text-amber-400">
                      Your identity is not yet verified. Complete KYC with your PAN card details to unlock Form-I claim filing, employment eligibility checks, and compensation tracking.
                    </p>
                    <Button
                      size="sm"
                      className="mt-3 bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                      onClick={() => window.location.href = '/'}
                    >
                      Complete KYC Now <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Action Cards Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

              {/* File Form-I Claim */}
              <div className={cn(
                'group relative overflow-hidden rounded-xl border p-5 transition-all hover:shadow-md cursor-pointer',
                isKycVerified
                  ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 hover:border-emerald-300 dark:border-emerald-800 dark:from-emerald-950/40 dark:to-teal-950/40'
                  : 'border-border bg-muted/30 opacity-60 cursor-not-allowed'
              )} onClick={() => {
                if (!isKycVerified) { toast.error('Complete KYC first to file a claim'); return }
                setShowFormI(true)
              }}>
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-emerald-100 p-2.5 dark:bg-emerald-900/40 shrink-0">
                    <FilePlus2 className="h-6 w-6 text-emerald-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">File Form-I Claim</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Submit your land acquisition compensation claim under the Coal Bearing Areas Act.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px] border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300">
                    Form-I • M05
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-emerald-600 transition-colors" />
                </div>
              </div>

              {/* Track Existing Claims */}
              <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-border/80 cursor-pointer"
                onClick={() => { document.getElementById('claims-section')?.scrollIntoView({ behavior: 'smooth' }) }}>
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-blue-50 p-2.5 dark:bg-blue-950/40 shrink-0">
                    <BarChart3 className="h-6 w-6 text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Track My Claims</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      View status, approval history, and payment progress for your submitted claims.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px]">
                    {claims.length} claim{claims.length !== 1 ? 's' : ''}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-blue-600 transition-colors" />
                </div>
              </div>

              {/* Employment Status */}
              <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-border/80">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-purple-50 p-2.5 dark:bg-purple-950/40 shrink-0">
                    <Briefcase className="h-6 w-6 text-purple-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Employment Eligibility</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Check if you qualify for ECL employment as a land loser nominee.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className={cn('text-[10px]', caps?.already_employed ? 'border-purple-300 text-purple-700' : '')}>
                    {caps?.already_employed ? 'Employed' : 'Check eligibility'}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-purple-600 transition-colors" />
                </div>
              </div>

              {/* Share Register */}
              {shareEntries.length > 0 && (
                <div className="group relative overflow-hidden rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-yellow-50 p-5 transition-all hover:shadow-md dark:border-amber-800 dark:from-amber-950/40 dark:to-yellow-950/40">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-amber-100 p-2.5 dark:bg-amber-900/40 shrink-0">
                      <Landmark className="h-6 w-6 text-amber-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-foreground">Share Register</p>
                      <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                        {shareEntries.length} land acquisition share {shareEntries.length === 1 ? 'entry' : 'entries'} found in your name.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300">
                      {shareEntries.length} {shareEntries.length === 1 ? 'entry' : 'entries'}
                    </Badge>
                  </div>
                </div>
              )}

              {/* Nominee / Family Census */}
              <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-border/80">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-teal-50 p-2.5 dark:bg-teal-950/40 shrink-0">
                    <Users className="h-6 w-6 text-teal-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Family & Nominees</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      View your registered family members and nominee details for compensation.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px]">PAF Census</Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-teal-600 transition-colors" />
                </div>
              </div>

              {/* Help & Guides */}
              <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-border/80">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-slate-100 p-2.5 dark:bg-slate-800 shrink-0">
                    <BookOpen className="h-6 w-6 text-slate-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Help & Guides</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Learn about the land acquisition process, your rights, and the compensation framework.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px]">Documentation</Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-slate-600 transition-colors" />
                </div>
              </div>
            </div>

            {/* Claims Section */}
            <div id="claims-section">
              <div className="flex items-center justify-between mb-4">
                <h2 className="flex items-center gap-2 text-base font-bold">
                  <FileText className="h-5 w-5 text-emerald-600" />
                  My Form-I Claims
                </h2>
                {isKycVerified && (
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 gap-1.5 cursor-pointer shadow-sm"
                    onClick={() => setShowFormI(true)}
                  >
                    <Plus className="h-3.5 w-3.5" /> File New Claim
                  </Button>
                )}
              </div>

              {claims.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/70 bg-card/50">
                  <div className="flex flex-col items-center py-14 text-center px-6">
                    <div className="rounded-2xl bg-muted/60 p-4 mb-4">
                      <Sprout className="h-10 w-10 text-muted-foreground/50" />
                    </div>
                    <p className="text-sm font-semibold">No Form-I Claims Filed Yet</p>
                    <p className="mt-1.5 text-xs text-muted-foreground max-w-sm">
                      {isKycVerified
                        ? 'When the claim window opens for your village/mouza, click "File New Claim" above to start the process.'
                        : 'Complete your KYC verification first to become eligible to file Form-I land compensation claims.'}
                    </p>
                    {isKycVerified ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-5 gap-2 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        onClick={() => setShowFormI(true)}
                      >
                        <FilePlus2 className="h-4 w-4" />
                        File Form-I Claim
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="mt-5 gap-2 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                        onClick={() => window.location.href = '/'}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Complete KYC to Apply
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {claims.map((c) => {
                    const meta = CLAIM_STATE_META[c.state] ?? CLAIM_STATE_META['DRAFT']
                    return (
                      <div key={c.id} className="rounded-xl border border-border/60 bg-card shadow-sm overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-muted/30 px-5 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                            <p className="font-mono text-sm font-bold">{c.claim_code}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold', meta.color)}>
                              {meta.icon}
                              {meta.label}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setShowFormI(true)}
                              className="h-7 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" /> View Claim
                            </Button>
                          </div>
                        </div>

                        <div className="p-5 space-y-3">
                          {c.submitted_at && (
                            <p className="text-xs text-muted-foreground">
                              Submitted: {new Date(c.submitted_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </p>
                          )}

                          {c.plots.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Land Plots</p>
                              {c.plots.map((p) => (
                                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                                  <span className="font-semibold">Plot {p.plot_no || '—'}</span>
                                  <span className="text-muted-foreground">Khatian {p.khatian_no || '—'}</span>
                                  <span className="font-mono">{Number(p.own_share_acres).toFixed(4)} ac</span>
                                  <span className={cn(
                                    'font-medium',
                                    p.title_approval_status === 'APPROVED' ? 'text-emerald-600' : 'text-muted-foreground'
                                  )}>
                                    Title: {p.title_approval_status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {(c.bank_account_number || c.bank_name) && (
                            <div className="rounded-lg bg-emerald-50/50 border border-emerald-200/60 p-3 text-xs space-y-1.5 dark:bg-emerald-950/20 dark:border-emerald-800/40">
                              <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                                <Landmark className="h-3.5 w-3.5 text-emerald-600" />
                                Bank Account Details (Disbursement)
                              </p>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                                <div>
                                  <span className="text-muted-foreground block text-[10px]">Bank</span>
                                  <span className="font-semibold text-foreground">{c.bank_name || '—'}</span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block text-[10px]">Branch</span>
                                  <span className="font-medium text-foreground">{c.bank_branch || '—'}</span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block text-[10px]">Account No</span>
                                  <span className="font-mono font-semibold text-foreground">{c.bank_account_number || '—'}</span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block text-[10px]">IFSC</span>
                                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{c.bank_ifsc || '—'}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {c.ecl_approval_status === 'APPROVED' && (
                            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:border-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              Approved by ECL — payment processing will follow
                            </div>
                          )}

                          {c.form_v_eligible && (
                            <div className="flex items-center gap-2 rounded-lg bg-purple-50 border border-purple-200 px-3 py-2.5 text-xs font-semibold text-purple-700 dark:bg-purple-950 dark:border-purple-800 dark:text-purple-300">
                              <Star className="h-4 w-4 shrink-0" />
                              Form-V (Solatium &amp; Interest) eligible
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Share Register Section */}
            {shareEntries.length > 0 && (
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold mb-4">
                  <Landmark className="h-5 w-5 text-amber-600" />
                  Share Register Entries
                </h2>
                <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                  <div className="divide-y divide-border/50">
                    {shareEntries.map((s, i) => (
                      <div key={s.share_reg_id} className="flex items-center justify-between px-5 py-3">
                        <span className="font-mono text-xs text-muted-foreground">#{i + 1} — {s.share_reg_id}</span>
                        <Badge variant="outline" className="text-[10px]">{s.share_status}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Help Card */}
            <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 p-5 dark:border-blue-900/40 dark:from-blue-950/20 dark:to-indigo-950/20">
              <div className="flex items-start gap-4">
                <div className="rounded-xl bg-blue-100 p-2.5 dark:bg-blue-900/40 shrink-0">
                  <Info className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-blue-900 dark:text-blue-200">Need Help?</p>
                  <p className="mt-1 text-xs text-blue-700/80 dark:text-blue-400 leading-relaxed">
                    For assistance with your claim, contact your local ECL Unit Office or call the COALRR helpline.
                    Bring your PAN card, Aadhaar, and land documents for verification.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="flex items-center gap-1.5 rounded-md bg-white/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      <Phone className="h-3 w-3" /> 1800-XXX-XXXX (Toll Free)
                    </span>
                    <span className="flex items-center gap-1.5 rounded-md bg-white/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      <MapPin className="h-3 w-3" /> Visit nearest ECL Unit Office
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-4 text-center text-[11px] text-muted-foreground mt-8">
        <p>COALRR Citizen Portal — Coal Land Acquisition, Rehabilitation &amp; Resettlement</p>
        <p className="mt-0.5">Eastern Coalfields Limited • Ministry of Coal, Govt. of India</p>
      </footer>
    </div>
  )
}
