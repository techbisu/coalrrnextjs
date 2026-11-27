'use client'

import React, { useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Search, ShieldAlert, CheckCircle2, Clock, Landmark, ArrowLeft, Loader2 } from 'lucide-react'
import Link from 'next/link'

interface TrackedClaim {
  claim_code: string
  status: string
  claimant_name: string
  pan_masked: string
  mobile_masked: string
  submitted_at: string | null
  statutory_notice_expiry: string | null
  ecl_approval_status: string
  plots_count: number
  total_share_acres: string
}

export function PublicClaimTrackerView() {
  const [claimRef, setClaimRef] = useState('')
  const [mobileLast4, setMobileLast4] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [claim, setClaim] = useState<TrackedClaim | null>(null)

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setClaim(null)

    if (!claimRef.trim()) {
      setError('Please enter your Claim Reference Number')
      return
    }

    if (!/^\d{4}$/.test(mobileLast4)) {
      setError('Please enter the last 4 digits of your registered mobile number')
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch('/api/citizen/claims/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_ref: claimRef.trim(),
          mobile_last4: mobileLast4.trim(),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Failed to track claim. Please verify your reference and mobile.')
      } else if (data.claim) {
        setClaim(data.claim)
      }
    } catch (err: any) {
      setError(err.message || 'Network error occurred. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Home
        </Link>
        <span className="text-xs text-muted-foreground">COALRR Public Services</span>
      </div>

      <div className="text-center space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Public Claim Status Tracker
        </h1>
        <p className="text-sm text-muted-foreground">
          Track the live statutory status of your Form-I land claim without logging in.
        </p>
      </div>

      <Card className="border border-border/80 shadow-xs">
        <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Search className="h-4 w-4 text-primary" /> Track by Claim Reference
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <form onSubmit={handleTrack} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="claim_ref" className="text-xs">
                Claim Reference Code / ID *
              </Label>
              <Input
                id="claim_ref"
                placeholder="e.g. CLM-2026-0001 or UUID"
                value={claimRef}
                onChange={(e) => setClaimRef(e.target.value)}
                className="font-mono text-sm uppercase"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mobile_last4" className="text-xs">
                Last 4 Digits of Registered Mobile Number *
              </Label>
              <Input
                id="mobile_last4"
                placeholder="e.g. 1210"
                maxLength={4}
                value={mobileLast4}
                onChange={(e) => setMobileLast4(e.target.value.replace(/\D/g, ''))}
                className="font-mono text-sm tracking-widest"
                required
              />
              <p className="text-[11px] text-muted-foreground">
                For privacy protection, matching mobile digits are required to view status.
              </p>
            </div>

            {error && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full text-xs h-9 gap-1.5"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verifying Records...
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5" /> Check Status
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Claim Result Card */}
      {claim && (
        <Card className="border border-emerald-300/70 bg-card shadow-xs animate-in fade-in-50">
          <CardHeader className="pb-3 border-b border-border/60 bg-emerald-500/5">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-foreground">
                  Claim #{claim.claim_code}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Claimant: <span className="font-medium text-foreground">{claim.claimant_name}</span>
                </p>
              </div>
              <Badge className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
                {claim.status}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-md bg-muted/30 border border-border/40">
                <span className="text-muted-foreground block text-[11px]">Masked PAN</span>
                <span className="font-mono font-medium">{claim.pan_masked}</span>
              </div>
              <div className="p-2.5 rounded-md bg-muted/30 border border-border/40">
                <span className="text-muted-foreground block text-[11px]">Registered Mobile</span>
                <span className="font-mono font-medium">{claim.mobile_masked}</span>
              </div>
              <div className="p-2.5 rounded-md bg-muted/30 border border-border/40">
                <span className="text-muted-foreground block text-[11px]">Submitted Date</span>
                <span className="font-medium">{claim.submitted_at || 'Under Intake'}</span>
              </div>
              <div className="p-2.5 rounded-md bg-muted/30 border border-border/40">
                <span className="text-muted-foreground block text-[11px]">Land Acreage</span>
                <span className="font-medium">{claim.total_share_acres} Acres ({claim.plots_count} plots)</span>
              </div>
            </div>

            <div className="rounded-md border border-border/60 p-3 space-y-2 bg-muted/10 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">ECL Colliery Scrutiny</span>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {claim.ecl_approval_status}
                </Badge>
              </div>
              {claim.statutory_notice_expiry && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">21-Day Statutory Notice Ends</span>
                  <span className="font-medium text-amber-600 dark:text-amber-400">
                    {claim.statutory_notice_expiry}
                  </span>
                </div>
              )}
            </div>

            <div className="text-center pt-2">
              <p className="text-[11px] text-muted-foreground">
                Need to download certified copies or manage employment nominations?{' '}
                <Link href="/" className="text-primary font-medium hover:underline">
                  Sign in with OTP
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
