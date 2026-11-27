'use client'

import React, { useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import {
  ShieldCheck,
  User,
  Phone,
  CreditCard,
  FileCheck2,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

export function CitizenProfileView() {
  const { data: profileData, isLoading, refetch } = useQuery({
    queryKey: ['citizen_profile'],
    queryFn: async () => {
      const res = await fetch('/api/citizen/profile')
      if (!res.ok) throw new Error('Failed to load profile')
      const json = await res.json()
      return json.profile
    },
  })

  // Mobile change modal / form state
  const [showMobileModal, setShowMobileModal] = useState(false)
  const [newMobile, setNewMobile] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [isSendingOtp, setIsSendingOtp] = useState(false)
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  const [isWithdrawingConsent, setIsWithdrawingConsent] = useState(false)

  const handleSendOtp = async () => {
    if (!/^[6-9]\d{9}$/.test(newMobile)) {
      toast.error('Please enter a valid 10-digit Indian mobile number')
      return
    }

    setIsSendingOtp(true)
    try {
      const res = await fetch('/api/citizen/profile/mobile-change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_otp', new_mobile: newMobile }),
      })
      const data = await res.json()
      if (res.ok) {
        toast.success(data.message || 'OTP sent successfully')
        setOtpSent(true)
      } else {
        toast.error(data.error || 'Failed to send OTP')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error sending OTP')
    } finally {
      setIsSendingOtp(false)
    }
  }

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(otp)) {
      toast.error('Please enter the 6-digit OTP')
      return
    }

    setIsVerifyingOtp(true)
    try {
      const res = await fetch('/api/citizen/profile/mobile-change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_otp',
          new_mobile: newMobile,
          otp,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        toast.success('Mobile number updated successfully!')
        setShowMobileModal(false)
        setOtpSent(false)
        setNewMobile('')
        setOtp('')
        refetch()
      } else {
        toast.error(data.error || 'Failed to verify OTP')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error verifying OTP')
    } finally {
      setIsVerifyingOtp(false)
    }
  }

  const handleWithdrawConsent = async () => {
    if (!confirm('Are you sure you want to withdraw your DPDP digital consent? You may need to provide consent again when filing statutory claims.')) {
      return
    }

    setIsWithdrawingConsent(true)
    try {
      const res = await fetch('/api/citizen/profile', { method: 'DELETE' })
      const data = await res.json()
      if (res.ok) {
        toast.success('Digital consent withdrawn successfully')
        refetch()
      } else {
        toast.error(data.error || 'Failed to withdraw consent')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error withdrawing consent')
    } finally {
      setIsWithdrawingConsent(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const p = profileData || {}

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/citizen"
          className="inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Dashboard
        </Link>
        <span className="text-xs text-muted-foreground">Digital Identity & KYC Center</span>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Citizen Profile & KYC
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage your verified statutory identity, masked credentials, and DPDP digital consent
          </p>
        </div>
        <Badge
          className="text-xs px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          <ShieldCheck className="mr-1 h-3.5 w-3.5" /> {p.kyc_status || 'VERIFIED'}
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Identity & Personal Info */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-primary" /> Statutory Personal Details
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3.5 text-xs">
            <div>
              <span className="text-muted-foreground block text-[11px]">Full Name (as per PAN/ROR)</span>
              <span className="font-semibold text-sm text-foreground">{p.full_name || 'N/A'}</span>
            </div>
            {p.father_husband_name && (
              <div>
                <span className="text-muted-foreground block text-[11px]">Father / Husband Name</span>
                <span className="font-medium text-foreground">{p.father_husband_name}</span>
              </div>
            )}
            <div>
              <span className="text-muted-foreground block text-[11px]">Masked PAN / Identity Reference</span>
              <span className="font-mono font-medium text-foreground">{p.masked_pan || 'XXXX-XXXX-XXXX-••••'}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[11px]">KYC Verification Status</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> Verified via Pan-Seeding
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Contact Point & Mobile Updates */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Phone className="h-4 w-4 text-primary" /> Verified Contact Mobile
              </CardTitle>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs px-2.5"
                onClick={() => setShowMobileModal(!showMobileModal)}
              >
                Change Number
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-3.5 text-xs">
            <div>
              <span className="text-muted-foreground block text-[11px]">Registered Mobile Number</span>
              <span className="font-mono text-sm font-semibold text-foreground">
                +91 {p.masked_mobile || '••••••••••'}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Official notifications, OTP verifications, and disbursement RTGS updates are dispatched to this number.
            </p>

            {/* Mobile update panel */}
            {showMobileModal && (
              <div className="rounded-lg border border-border p-3 space-y-3 bg-muted/30 animate-in fade-in-50">
                <h4 className="font-medium text-xs">Request Mobile Number Update</h4>
                <div className="space-y-1.5">
                  <Label htmlFor="new_mobile" className="text-[11px]">New 10-Digit Mobile Number</Label>
                  <div className="flex gap-2">
                    <Input
                      id="new_mobile"
                      placeholder="e.g. 9876543210"
                      maxLength={10}
                      value={newMobile}
                      onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, ''))}
                      className="font-mono text-xs h-8"
                      disabled={otpSent}
                    />
                    {!otpSent && (
                      <Button
                        size="sm"
                        onClick={handleSendOtp}
                        disabled={isSendingOtp}
                        className="h-8 text-xs shrink-0"
                      >
                        {isSendingOtp ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Send OTP'}
                      </Button>
                    )}
                  </div>
                </div>

                {otpSent && (
                  <div className="space-y-1.5 pt-1">
                    <Label htmlFor="otp" className="text-[11px]">Enter 6-Digit OTP</Label>
                    <div className="flex gap-2">
                      <Input
                        id="otp"
                        placeholder="e.g. 123456"
                        maxLength={6}
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                        className="font-mono text-xs h-8 tracking-widest"
                      />
                      <Button
                        size="sm"
                        onClick={handleVerifyOtp}
                        disabled={isVerifyingOtp}
                        className="h-8 text-xs shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        {isVerifyingOtp ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Confirm'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bank Account Details */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" /> Verified Disbursement Bank Account
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-muted-foreground block text-[11px]">Bank Name</span>
                <span className="font-medium text-foreground">{p.bank?.bank_name || 'Recorded on Form-I'}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Branch</span>
                <span className="font-medium text-foreground">{p.bank?.bank_branch || 'Colliery Area Branch'}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Account Number (Masked)</span>
                <span className="font-mono font-medium text-foreground">{p.bank?.masked_account || 'XXXX...••••'}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">IFSC Code</span>
                <span className="font-mono font-medium text-foreground">{p.bank?.ifsc || 'SBIN000XXXX'}</span>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Bank accounts are cryptographically locked after Form-II scrutiny to ensure error-free RTGS settlement.
            </p>
          </CardContent>
        </Card>

        {/* DPDP Consent Status */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-primary" /> Digital Personal Data Protection (DPDP) Consent
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-muted-foreground block text-[11px]">Consent Status</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                  {p.dpdp_consent?.active ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Granted Under DPDP Act 2023
                    </>
                  ) : (
                    <span className="text-amber-600">No Active Consent</span>
                  )}
                </span>
              </div>
              {p.dpdp_consent?.latest_consent_date && (
                <div className="text-right">
                  <span className="text-muted-foreground block text-[11px]">Granted On</span>
                  <span className="font-mono text-muted-foreground">
                    {new Date(p.dpdp_consent.latest_consent_date).toLocaleDateString('en-IN')}
                  </span>
                </div>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              Your land, identity, and banking data are processed exclusively for statutory acquisition awards under Section 9/11 of CBA Act. You may withdraw consent at any time.
            </p>

            {p.dpdp_consent?.active && (
              <div className="pt-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs h-7 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleWithdrawConsent}
                  disabled={isWithdrawingConsent}
                >
                  {isWithdrawingConsent ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 mr-1" />
                  )}
                  Withdraw Digital Consent
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
