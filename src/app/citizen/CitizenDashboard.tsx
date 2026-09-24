'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Landmark, FileText, LogOut, ShieldCheck, Loader2, Sprout } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { toast } from 'sonner'

interface CapabilityClaim {
  id: string
  claim_code: string
  state: string
  submitted_at: string | null
  form_v_eligible: boolean
  ecl_approval_status: string | null
  plots: { id: string; plot_no: string | null; khatian_no: string | null; own_share_acres: string; opted_monetary: boolean; title_approval_status: string }[]
}

interface Capabilities {
  land_owner_id: string | null
  kyc_status: string
  claims: CapabilityClaim[]
  share_register_entries: { share_reg_id: string; share_status: string }[]
  already_employed: boolean
}

export function CitizenDashboard({ fullName, panLast4, kycStatus }: { fullName: string; panLast4: string; kycStatus: string }) {
  const router = useRouter()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/citizen/capabilities')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))
      .then((d) => setCaps(d.capabilities))
      .catch(() => toast.error('Failed to load your entitlements'))
      .finally(() => setLoading(false))
  }, [])

  async function logout() {
    await fetch('/api/citizen/auth/logout', { method: 'POST' })
    router.push('/citizen/portal')
    router.refresh()
  }

  const claims = caps?.claims ?? []

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-emerald-50/20">
      <header className="border-b border-border/60 bg-card/80 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="COALRR" className="h-8 w-8 object-contain" />
            <div>
              <p className="text-sm font-semibold leading-tight">{fullName || 'Citizen'}</p>
              <p className="text-xs text-muted-foreground leading-tight">
                {panLast4 ? `PAN •••• ${panLast4}` : 'KYC Pending'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={logout} className="text-muted-foreground">
            <LogOut className="h-4 w-4" /> Logout
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            KYC: <span className="font-semibold">{kycStatus}</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <Landmark className="h-4 w-4 text-muted-foreground" />
            Share register entries: <span className="font-semibold">{caps?.share_register_entries.length ?? '—'}</span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : claims.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 bg-card/50 py-16 text-center">
            <Sprout className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium">No Form-I claims yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              When the claim window opens for your village, you can file your claim here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <FileText className="h-5 w-5 text-emerald-600" /> Your Form-I Claims
            </h2>
            {claims.map((c) => (
              <div key={c.id} className="rounded-xl border border-border/60 bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-sm font-semibold">{c.claim_code}</p>
                  <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium">{c.state}</span>
                </div>
                <div className="mt-3 space-y-2">
                  {c.plots.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs">
                      <span className="font-medium">Plot {p.plot_no || '—'}</span>
                      <span className="text-muted-foreground">Khatian {p.khatian_no || '—'}</span>
                      <span>{Number(p.own_share_acres).toFixed(4)} acres</span>
                      <span className={p.title_approval_status === 'APPROVED' ? 'font-medium text-emerald-600' : 'text-muted-foreground'}>
                        Title: {p.title_approval_status}
                      </span>
                    </div>
                  ))}
                </div>
                {c.ecl_approval_status === 'APPROVED' && (
                  <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    ✅ Approved by ECL — payment processing will follow
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
