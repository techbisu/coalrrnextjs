'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Loader2,
  Smartphone,
  ShieldCheck,
  KeyRound,
  Calendar,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  UserCheck,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

type Step = 'mobile' | 'otp' | 'pan_dob' | 'confirm'

export default function CitizenLoginPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('mobile')
  const [loading, setLoading] = useState(false)

  // Step 1: Mobile & OTP
  const [mobile, setMobile] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [otp, setOtp] = useState('')
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [verifiedMobileMasked, setVerifiedMobileMasked] = useState('')

  // Step 2: PAN & DOB
  const [pan, setPan] = useState('')
  const [dob, setDob] = useState('')

  // Step 3: Confirmation
  const [legalName, setLegalName] = useState('')
  const [fatherHusbandName, setFatherHusbandName] = useState('')
  const [gender, setGender] = useState('')
  const [readOnlyFields, setReadOnlyFields] = useState<string[]>([])
  const [kycSource, setKycSource] = useState<string>('')
  const [isConfirmed, setIsConfirmed] = useState(false)

  // Step 1: Send OTP
  async function sendOtp(e: React.FormEvent) {
    e.preventDefault()
    const cleanMobile = mobile.replace(/\D/g, '')
    if (cleanMobile.length < 10) {
      toast.error('Please enter a valid 10-digit mobile number')
      return
    }

    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: cleanMobile }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to send OTP')
      setSessionId(data.sessionId)
      if (data.devOtp) setDevOtp(data.devOtp)
      setStep('otp')
      toast.success('OTP sent to your mobile number')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to send OTP')
    } finally {
      setLoading(false)
    }
  }

  // Step 1.2: Verify OTP
  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!otp.trim()) {
      toast.error('Please enter the OTP')
      return
    }

    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, otp: otp.trim() }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Invalid OTP')

      if (data.kyc_required) {
        setVerifiedMobileMasked(data.mobile_masked || `+91 ******${mobile.replace(/\D/g, '').slice(-4)}`)
        setStep('pan_dob')
        toast.success('Mobile verified successfully! Proceed to KYC.')
      } else {
        toast.success('Welcome back! Logging you in...')
        window.location.href = '/citizen'
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Invalid OTP')
    } finally {
      setLoading(false)
    }
  }

  // Step 2: Fetch KYC using PAN + DOB
  async function handlePanDobKyc(e: React.FormEvent) {
    e.preventDefault()
    const cleanPan = pan.trim().toUpperCase()
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      toast.error('Please enter a valid 10-digit PAN format (e.g. ABCDE1234F)')
      return
    }

    if (!dob) {
      toast.error('Please select your Date of Birth')
      return
    }

    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/kyc-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pan_number: cleanPan, dob }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to verify PAN details')

      setLegalName(data.legal_name || '')
      setFatherHusbandName(data.father_husband_name || '')
      setGender(data.gender || '')
      const roFields = data.read_only_fields || (data.is_service_verified ? ['name', 'father_husband_name', 'gender'] : [])
      setReadOnlyFields(roFields)
      setKycSource(
        data.source === 'LAND_RECORDS'
          ? 'Land Records & KYC Database'
          : data.source === 'CITIZEN_ACCOUNT'
          ? 'Citizen KYC Database'
          : data.is_service_verified
          ? 'Income Tax / NSDL PAN Service'
          : 'Manual Verification'
      )
      setIsConfirmed(true)
      setStep('confirm')
      toast.success(data.matched || data.is_service_verified ? 'KYC Record fetched successfully!' : 'PAN verified. Please fill in details.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'KYC verification failed')
    } finally {
      setLoading(false)
    }
  }

  // Step 3: Complete Registration & Open Session
  async function handleConfirmAndRegister() {
    if (!legalName.trim()) {
      toast.error('Please enter your full legal name')
      return
    }
    if (!isConfirmed) {
      toast.error('Please confirm your details to proceed')
      return
    }

    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          otp: otp.trim(),
          pan_number: pan.trim().toUpperCase(),
          dob,
          full_name: legalName.trim(),
          father_husband_name: fatherHusbandName.trim() || undefined,
          gender: gender || undefined,
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Registration failed')

      toast.success('Account successfully registered! Logging you in...')
      window.location.href = '/citizen'
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 p-4 font-sans text-slate-100">
      <div className="w-full max-w-lg">
        {/* Header Branding */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-2 shadow-inner">
            <img src="/logo.svg" alt="COALRR Logo" className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">COALRR Citizen Portal</h1>
          <p className="text-xs text-emerald-400 font-medium mt-0.5">
            Ministry of Coal • Land Loser Claims &amp; Entitlements
          </p>
        </div>

        {/* Stepper Indicator */}
        <div className="mb-6 grid grid-cols-3 gap-2 px-2">
          <div className={`rounded-lg p-2 text-center border transition-all ${step === 'mobile' || step === 'otp' ? 'border-emerald-500 bg-emerald-950/40 text-emerald-400 shadow-sm' : 'border-slate-800 bg-slate-900/40 text-slate-400'}`}>
            <p className="text-[10px] font-bold uppercase tracking-wider">Step 1</p>
            <p className="text-xs font-semibold">Mobile &amp; OTP</p>
          </div>
          <div className={`rounded-lg p-2 text-center border transition-all ${step === 'pan_dob' ? 'border-emerald-500 bg-emerald-950/40 text-emerald-400 shadow-sm' : 'border-slate-800 bg-slate-900/40 text-slate-400'}`}>
            <p className="text-[10px] font-bold uppercase tracking-wider">Step 2</p>
            <p className="text-xs font-semibold">PAN &amp; DOB</p>
          </div>
          <div className={`rounded-lg p-2 text-center border transition-all ${step === 'confirm' ? 'border-emerald-500 bg-emerald-950/40 text-emerald-400 shadow-sm' : 'border-slate-800 bg-slate-900/40 text-slate-400'}`}>
            <p className="text-[10px] font-bold uppercase tracking-wider">Step 3</p>
            <p className="text-xs font-semibold">Confirmation</p>
          </div>
        </div>

        {/* Card Box */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 backdrop-blur-xl p-6 sm:p-8 shadow-2xl shadow-emerald-950/50">
          {/* STEP 1: MOBILE NUMBER */}
          {step === 'mobile' && (
            <form onSubmit={sendOtp} className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">Enter Mobile Number</h2>
                  <p className="text-xs text-slate-400">We will send a one-time password (OTP) to verify</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium text-slate-300">Mobile Number</Label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-xs font-semibold text-slate-400 border-r border-slate-700 pr-2">
                    +91
                  </span>
                  <Input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="pl-14 bg-slate-950/60 border-slate-700 text-white placeholder:text-slate-600 focus:border-emerald-500"
                    maxLength={10}
                    required
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Your mobile number will be securely verified for login access.
                </p>
              </div>

              <Button
                type="submit"
                disabled={loading || mobile.replace(/\D/g, '').length < 10}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 shadow-lg shadow-emerald-950/50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending OTP...
                  </>
                ) : (
                  <>
                    Get OTP <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}

          {/* STEP 1.2: OTP INPUT */}
          {step === 'otp' && (
            <form onSubmit={verifyOtp} className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">Enter OTP Verification</h2>
                  <p className="text-xs text-slate-400">
                    OTP sent to <span className="font-semibold text-slate-200">+91 {mobile}</span>
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <Label className="text-xs font-medium text-slate-300">6-Digit OTP</Label>
                  <button
                    type="button"
                    onClick={() => setStep('mobile')}
                    className="text-xs text-emerald-400 hover:underline cursor-pointer"
                  >
                    Change Mobile
                  </button>
                </div>
                <Input
                  inputMode="numeric"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="• • • • • •"
                  className="bg-slate-950/60 border-slate-700 text-white text-center text-lg tracking-[0.4em] font-mono placeholder:text-slate-600 focus:border-emerald-500"
                  maxLength={8}
                  required
                  autoFocus
                />
              </div>

              {devOtp && (
                <div
                  onClick={() => setOtp(devOtp)}
                  className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between cursor-pointer hover:bg-emerald-900/50 transition-colors"
                  title="Click to auto-fill OTP"
                >
                  <span>Demo OTP (click to autofill):</span>
                  <span className="font-mono font-bold text-sm bg-emerald-500/20 px-2 py-0.5 rounded">{devOtp}</span>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading || !otp}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 shadow-lg shadow-emerald-950/50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying...
                  </>
                ) : (
                  <>
                    Verify OTP <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}

          {/* STEP 2: PAN & DOB INPUT */}
          {step === 'pan_dob' && (
            <form onSubmit={handlePanDobKyc} className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">PAN &amp; Date of Birth</h2>
                  <p className="text-xs text-slate-400">Provide details for Income Tax / Land Record verification</p>
                </div>
              </div>

              {/* Verified mobile pill */}
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950/50 border border-slate-800 text-xs">
                <span className="text-slate-400">Verified Mobile:</span>
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {verifiedMobileMasked || mobile}
                </span>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-slate-300">Permanent Account Number (PAN)</Label>
                  <Input
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                    placeholder="ABCDE1234F"
                    className="bg-slate-950/60 border-slate-700 text-white tracking-widest font-mono uppercase placeholder:text-slate-600 focus:border-emerald-500"
                    maxLength={10}
                    required
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" /> Date of Birth (DOB)
                  </Label>
                  <Input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="bg-slate-950/60 border-slate-700 text-white placeholder:text-slate-600 focus:border-emerald-500 block w-full"
                    required
                  />
                  <p className="text-[11px] text-slate-500">As registered on your official PAN card.</p>
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading || pan.trim().length !== 10 || !dob}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 shadow-lg shadow-emerald-950/50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Fetching KYC Records...
                  </>
                ) : (
                  <>
                    Fetch KYC Details <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}

          {/* STEP 3: CONFIRMATION SCREEN */}
          {step === 'confirm' && (
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">Confirm Your Identity</h2>
                  <p className="text-xs text-slate-400">Verify your fetched official identity record</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-medium text-slate-300">Full Legal Name</Label>
                    {readOnlyFields.includes('name') && (
                      <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold">
                        Verified via PAN
                      </span>
                    )}
                  </div>
                  <Input
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Enter your full legal name"
                    readOnly={readOnlyFields.includes('name')}
                    className={cn(
                      'border-slate-700 text-white font-semibold focus:border-emerald-500',
                      readOnlyFields.includes('name') ? 'bg-slate-900/90 cursor-not-allowed text-slate-300' : 'bg-slate-950/60'
                    )}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-medium text-slate-300">Father / Husband Name</Label>
                    {readOnlyFields.includes('father_husband_name') && (
                      <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold">
                        Verified via PAN
                      </span>
                    )}
                  </div>
                  <Input
                    value={fatherHusbandName}
                    onChange={(e) => setFatherHusbandName(e.target.value)}
                    placeholder="Enter father or husband name"
                    readOnly={readOnlyFields.includes('father_husband_name')}
                    className={cn(
                      'border-slate-700 text-white font-semibold focus:border-emerald-500',
                      readOnlyFields.includes('father_husband_name') ? 'bg-slate-900/90 cursor-not-allowed text-slate-300' : 'bg-slate-950/60'
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-medium text-slate-300">Gender</Label>
                    {readOnlyFields.includes('gender') && (
                      <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold">
                        Verified via PAN
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Male', val: 'M' },
                      { label: 'Female', val: 'F' },
                      { label: 'Other', val: 'O' },
                    ].map((g) => {
                      const isSelected = gender === g.val || gender?.toUpperCase() === g.label.toUpperCase()
                      const isReadOnly = readOnlyFields.includes('gender')
                      return (
                        <button
                          key={g.val}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => !isReadOnly && setGender(g.val)}
                          className={cn(
                            'py-2 px-3 text-xs font-semibold rounded-lg border transition-all text-center',
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                              : 'bg-slate-950/60 text-slate-300 border-slate-700 hover:border-emerald-500/50',
                            isReadOnly && !isSelected ? 'opacity-40 cursor-not-allowed' : '',
                            isReadOnly && isSelected ? 'cursor-not-allowed' : 'cursor-pointer'
                          )}
                        >
                          {g.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Verified Details Summary */}
              <div className="space-y-2 rounded-lg bg-slate-950/60 border border-slate-800 p-3 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-400">PAN Number:</span>
                  <span className="font-mono font-semibold text-slate-200">{pan}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-400">Date of Birth:</span>
                  <span className="font-semibold text-slate-200">{dob}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-400">Verified Mobile:</span>
                  <span className="font-semibold text-emerald-400">{verifiedMobileMasked || mobile}</span>
                </div>
              </div>

              {/* Confirmation Checkbox */}
              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  I confirm that the above information is accurate and belongs to me as per official records.
                </span>
              </label>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep('pan_dob')}
                  disabled={loading}
                  className="flex-1 border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
                >
                  <ArrowLeft className="mr-1.5 h-4 w-4" /> Edit Details
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmAndRegister}
                  disabled={loading || !isConfirmed}
                  className="flex-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-lg shadow-emerald-950/50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Registering...
                    </>
                  ) : (
                    <>
                      Confirm &amp; Complete <CheckCircle2 className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <p className="mt-6 text-center text-xs text-slate-500">
          Protected by COALRR Enterprise Two-Way Cryptography &bull; Eastern Coalfields Limited
        </p>
      </div>
    </div>
  )
}

