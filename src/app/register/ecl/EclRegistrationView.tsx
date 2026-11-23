'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { toast } from 'sonner'
import { Captcha } from '@/modules/captcha/components/Captcha'
import {
  Building2,
  Shield,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Mail,
  Phone,
  Lock,
  User,
  BadgeCheck,
  Loader2,
  Eye,
  EyeOff,
  Clock,
  Landmark,
  Pickaxe,
  Check,
  X,
  RefreshCw,
  Sparkles,
  Info,
} from 'lucide-react'
import {
  UNIT_DESIGNATIONS,
  AREA_DESIGNATIONS,
  HQ_DESIGNATIONS,
  inferScopeFromDesignation,
  validateScopeRequirements,
  type ScopeLevel,
} from '@/core/config/user-scope.config'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface LookupOption {
  value: string
  label: string
}

export function EclRegistrationView() {
  const t = useAppTranslation('auth')
  const router = useRouter()

  // Stepper state: 1: Identity & Posting, 2: Dual Contact Verification, 3: Credentials & CAPTCHA, 4: Review & Submit
  const [currentStep, setCurrentStep] = React.useState<number>(1)

  // Section 1: Official Identity & Location State
  const [name, setName] = React.useState('')
  const [employeeId, setEmployeeId] = React.useState('')
  const [designation, setDesignation] = React.useState('')
  const [areaCd, setAreaCd] = React.useState('')
  const [mineCd, setMineCd] = React.useState('')

  const [areas, setAreas] = React.useState<LookupOption[]>([])
  const [mines, setMines] = React.useState<LookupOption[]>([])
  const [loadingAreas, setLoadingAreas] = React.useState(false)
  const [loadingMines, setLoadingMines] = React.useState(false)

  // Section 2: Contact Verification State
  const [email, setEmail] = React.useState('')
  const [emailSessionId, setEmailSessionId] = React.useState('')
  const [emailOtp, setEmailOtp] = React.useState('')
  const [emailOtpSent, setEmailOtpSent] = React.useState(false)
  const [emailSending, setEmailSending] = React.useState(false)
  const [emailVerifying, setEmailVerifying] = React.useState(false)
  const [emailVerified, setEmailVerified] = React.useState(false)
  const [emailOtpToken, setEmailOtpToken] = React.useState('')
  const [emailDevOtp, setEmailDevOtp] = React.useState<string | null>(null)
  const [emailCooldown, setEmailCooldown] = React.useState<number>(0)

  const [mobile, setMobile] = React.useState('')
  const [mobileSessionId, setMobileSessionId] = React.useState('')
  const [mobileOtp, setMobileOtp] = React.useState('')
  const [mobileOtpSent, setMobileOtpSent] = React.useState(false)
  const [mobileSending, setMobileSending] = React.useState(false)
  const [mobileVerifying, setMobileVerifying] = React.useState(false)
  const [mobileVerified, setMobileVerified] = React.useState(false)
  const [mobileOtpToken, setMobileOtpToken] = React.useState('')
  const [mobileDevOtp, setMobileDevOtp] = React.useState<string | null>(null)
  const [mobileCooldown, setMobileCooldown] = React.useState<number>(0)

  // Section 3: Credentials & CAPTCHA State
  const [username, setUsername] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirmPassword, setConfirmPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [captchaId, setCaptchaId] = React.useState('')
  const [captchaSolution, setCaptchaSolution] = React.useState('')

  // Section 4: Submission & Success State
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isSubmitted, setIsSubmitted] = React.useState(false)
  const [declared, setDeclared] = React.useState(false)

  // Scope inference
  const inferredScope: ScopeLevel | null = React.useMemo(() => {
    return inferScopeFromDesignation(designation)
  }, [designation])

  // Fetch Areas on mount
  React.useEffect(() => {
    let mounted = true
    setLoadingAreas(true)
    fetch('/api/master-data/lookup/area')
      .then((res) => res.json())
      .then((data) => {
        if (mounted && Array.isArray(data?.options)) {
          setAreas(data.options)
        }
      })
      .catch((err) => {
        console.error('Failed to load areas', err)
      })
      .finally(() => {
        if (mounted) setLoadingAreas(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  // Fetch Mines when area changes and scope is UNIT
  React.useEffect(() => {
    if (inferredScope === 'UNIT' && areaCd) {
      let mounted = true
      setLoadingMines(true)
      fetch(`/api/master-data/lookup/mine?area_cd=${encodeURIComponent(areaCd)}`)
        .then((res) => res.json())
        .then((data) => {
          if (mounted && Array.isArray(data?.options)) {
            setMines(data.options)
          }
        })
        .catch((err) => {
          console.error('Failed to load mines', err)
        })
        .finally(() => {
          if (mounted) setLoadingMines(false)
        })
      return () => {
        mounted = false
      }
    } else {
      setMines([])
      setMineCd('')
    }
  }, [inferredScope, areaCd])

  // Cooldown timer decrements
  React.useEffect(() => {
    if (emailCooldown <= 0) return
    const timer = setInterval(() => setEmailCooldown((prev) => prev - 1), 1000)
    return () => clearInterval(timer)
  }, [emailCooldown])

  React.useEffect(() => {
    if (mobileCooldown <= 0) return
    const timer = setInterval(() => setMobileCooldown((prev) => prev - 1), 1000)
    return () => clearInterval(timer)
  }, [mobileCooldown])

  // Reset location fields when designation changes scope
  const handleDesignationChange = (val: string) => {
    setDesignation(val)
    const newScope = inferScopeFromDesignation(val)
    if (newScope === 'HQ') {
      setAreaCd('')
      setMineCd('')
    } else if (newScope === 'AREA') {
      setMineCd('')
    }
  }

  // Password validation indicators
  const passwordChecks = React.useMemo(() => {
    const hasMinLength = password.length >= 8
    const hasLower = /[a-z]/.test(password)
    const hasUpper = /[A-Z]/.test(password)
    const hasNumber = /[0-9]/.test(password)
    const hasSpecial = /[^a-zA-Z0-9]/.test(password)
    const isMatched = confirmPassword.length > 0 && password === confirmPassword
    const allValid = hasMinLength && hasLower && hasUpper && hasNumber && hasSpecial

    let score = 0
    if (hasMinLength) score++
    if (hasLower) score++
    if (hasUpper) score++
    if (hasNumber) score++
    if (hasSpecial) score++

    return {
      hasMinLength,
      hasLower,
      hasUpper,
      hasNumber,
      hasSpecial,
      isMatched,
      allValid,
      score,
    }
  }, [password, confirmPassword])

  // Handlers for Email OTP
  const handleSendEmailOtp = async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid official email address.')
      return
    }

    setEmailSending(true)
    setEmailDevOtp(null)
    try {
      const res = await fetch('/api/auth/register/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: email.trim().toLowerCase(), type: 'email' }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send verification code')
      }

      setEmailSessionId(data.sessionId)
      setEmailOtpSent(true)
      setEmailCooldown(60)
      if (data.devOtp) {
        setEmailDevOtp(data.devOtp)
      }
      toast.success(data.message || 'OTP sent to your email.')
    } catch (err: any) {
      toast.error(err.message || 'Error sending email OTP')
    } finally {
      setEmailSending(false)
    }
  }

  const handleVerifyEmailOtp = async () => {
    if (!emailSessionId || !emailOtp || emailOtp.trim().length !== 6) {
      toast.error('Please enter the 6-digit OTP code received.')
      return
    }

    setEmailVerifying(true)
    try {
      const res = await fetch('/api/auth/register/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: emailSessionId,
          otp: emailOtp.trim(),
          contact: email.trim().toLowerCase(),
          type: 'email',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Invalid OTP code')
      }

      setEmailOtpToken(data.token)
      setEmailVerified(true)
      toast.success('Official email verified successfully!')
    } catch (err: any) {
      toast.error(err.message || 'Failed to verify email OTP')
    } finally {
      setEmailVerifying(false)
    }
  }

  // Handlers for Mobile OTP
  const handleSendMobileOtp = async () => {
    const cleanMobile = mobile.replace(/\D/g, '')
    if (cleanMobile.length !== 10) {
      toast.error('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    setMobileSending(true)
    setMobileDevOtp(null)
    try {
      const res = await fetch('/api/auth/register/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: cleanMobile, type: 'mobile' }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send mobile OTP')
      }

      setMobileSessionId(data.sessionId)
      setMobileOtpSent(true)
      setMobileCooldown(60)
      if (data.devOtp) {
        setMobileDevOtp(data.devOtp)
      }
      toast.success(data.message || 'OTP sent to your mobile.')
    } catch (err: any) {
      toast.error(err.message || 'Error sending mobile OTP')
    } finally {
      setMobileSending(false)
    }
  }

  const handleVerifyMobileOtp = async () => {
    const cleanMobile = mobile.replace(/\D/g, '')
    if (!mobileSessionId || !mobileOtp || mobileOtp.trim().length !== 6) {
      toast.error('Please enter the 6-digit OTP code received.')
      return
    }

    setMobileVerifying(true)
    try {
      const res = await fetch('/api/auth/register/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: mobileSessionId,
          otp: mobileOtp.trim(),
          contact: cleanMobile,
          type: 'mobile',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Invalid OTP code')
      }

      setMobileOtpToken(data.token)
      setMobileVerified(true)
      toast.success('Official mobile number verified successfully!')
    } catch (err: any) {
      toast.error(err.message || 'Failed to verify mobile OTP')
    } finally {
      setMobileVerifying(false)
    }
  }

  // Step 1 Validation Gate
  const isStep1Valid = React.useMemo(() => {
    if (!name.trim() || name.trim().length < 2) return false
    if (!employeeId.trim() || employeeId.trim().length < 3) return false
    if (!designation) return false
    if (!inferredScope) return false

    const scopeCheck = validateScopeRequirements(inferredScope, areaCd, mineCd)
    return scopeCheck.valid === true
  }, [name, employeeId, designation, inferredScope, areaCd, mineCd])

  // Step 2 Validation Gate
  const isStep2Valid = React.useMemo(() => {
    return emailVerified && Boolean(emailOtpToken) && mobileVerified && Boolean(mobileOtpToken)
  }, [emailVerified, emailOtpToken, mobileVerified, mobileOtpToken])

  // Step 3 Validation Gate
  const isStep3Valid = React.useMemo(() => {
    const validUsername = username.trim().length >= 3 && /^[a-zA-Z0-9_.-]+$/.test(username.trim())
    return validUsername && passwordChecks.allValid && passwordChecks.isMatched && Boolean(captchaId) && Boolean(captchaSolution)
  }, [username, passwordChecks, captchaId, captchaSolution])

  // Step 4 Final Registration Submission
  const handleSubmitRegistration = async () => {
    if (!isStep1Valid || !isStep2Valid || !isStep3Valid) {
      toast.error('Please complete and verify all required sections before submitting.')
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        name: name.trim(),
        employee_id: employeeId.trim().toUpperCase(),
        designation: designation.trim(),
        email: email.trim().toLowerCase(),
        email_otp_token: emailOtpToken,
        mobile: mobile.replace(/\D/g, ''),
        mobile_otp_token: mobileOtpToken,
        username: username.trim(),
        password,
        confirm_password: confirmPassword,
        area_cd: inferredScope === 'HQ' ? null : (areaCd || null),
        mine_cd: inferredScope === 'UNIT' ? (mineCd || null) : null,
        captcha_id: captchaId,
        captcha_solution: captchaSolution.trim(),
      }

      const res = await fetch('/api/auth/register/ecl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Registration submission failed')
      }

      toast.success('Registration application submitted successfully!')
      setIsSubmitted(true)
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred during registration.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Formatted Area & Mine labels for review
  const selectedAreaLabel = React.useMemo(() => {
    if (inferredScope === 'HQ') return 'Corporate Headquarters (Sanctoria)'
    const match = areas.find((a) => a.value === areaCd)
    return match ? match.label : areaCd || 'None'
  }, [inferredScope, areas, areaCd])

  const selectedMineLabel = React.useMemo(() => {
    if (inferredScope === 'HQ') return 'Not Applicable'
    if (inferredScope === 'AREA') return 'Area Jurisdiction (All Mines)'
    const match = mines.find((m) => m.value === mineCd)
    return match ? match.label : mineCd || 'None'
  }, [inferredScope, mines, mineCd])

  // ==========================================
  // SUCCESS SCREEN (ACKNOWLEDGMENT RECEIPT)
  // ==========================================
  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
        <div className="max-w-2xl w-full">
          <Card className="border-border shadow-xl bg-card overflow-hidden">
            {/* Header banner */}
            <div className="bg-primary/10 border-b border-primary/20 px-6 py-8 text-center relative overflow-hidden">
              <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-primary/10 rounded-full blur-xl pointer-events-none" />
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 mb-4 ring-8 ring-emerald-500/10">
                <ShieldCheck className="w-10 h-10" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Registration Application Submitted
              </h1>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-md mx-auto">
                Eastern Coalfields Limited Enterprise Official Registration Portal
              </p>
              <div className="mt-4 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5 animate-pulse" />
                <span>PENDING REVIEW (UNVERIFIED)</span>
              </div>
            </div>

            <CardContent className="p-6 space-y-6">
              {/* Statutory Notice */}
              <Alert className="bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200">
                <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <AlertDescription className="text-xs leading-relaxed">
                  <strong>Statutory Notice:</strong> Your registration has been placed in the Administrative Verification Queue.
                  In accordance with ECL enterprise security policies, self-registered accounts require physical credential verification
                  and role assignment by an authorized System Administrator before login access is activated.
                </AlertDescription>
              </Alert>

              {/* Application Details Summary */}
              <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 pb-2 flex items-center justify-between">
                  <span>Application Summary</span>
                  <span className="font-mono text-[11px] text-muted-foreground font-normal">
                    {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Employee Full Name</span>
                    <span className="font-semibold text-foreground">{name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">EIS / Employee ID</span>
                    <span className="font-mono font-bold text-foreground">{employeeId.toUpperCase()}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Designation</span>
                    <span className="font-semibold text-foreground">{designation}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Assigned Scope</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary">
                      {inferredScope === 'UNIT' && 'Unit Level (Colliery)'}
                      {inferredScope === 'AREA' && 'Area Level (Area HQ)'}
                      {inferredScope === 'HQ' && 'Corporate HQ (L&RE)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Posting Area</span>
                    <span className="text-foreground">{selectedAreaLabel}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Posting Colliery / Mine</span>
                    <span className="text-foreground">{selectedMineLabel}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Official Email</span>
                    <span className="font-mono text-foreground">{email}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Official Mobile</span>
                    <span className="font-mono text-foreground">+91 {mobile}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground block text-[11px]">Username</span>
                    <span className="font-mono font-semibold text-primary">{username}</span>
                  </div>
                </div>
              </div>

              {/* Instructions on next steps */}
              <div className="text-xs text-muted-foreground space-y-1.5 bg-background p-3.5 rounded-lg border border-border">
                <p className="font-semibold text-foreground">Next Steps for Account Activation:</p>
                <ol className="list-decimal list-inside space-y-1 pl-1">
                  <li>Your Area Personnel/L&RE Officer will be notified of this pending registration.</li>
                  <li>After physical credential verification, your enterprise permissions and roles will be mapped.</li>
                  <li>You will receive an activation SMS and email once access is granted.</li>
                </ol>
              </div>
            </CardContent>

            <CardFooter className="bg-muted/20 border-t border-border p-6 flex flex-col sm:flex-row gap-3 justify-between items-center">
              <Link href="/login" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md">
                  <ArrowRight className="w-4 h-4" />
                  Return to ECL Login Portal
                </Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => window.print()}
                className="w-full sm:w-auto text-xs"
              >
                Print / Save Acknowledgment
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    )
  }

  // ==========================================
  // PROGRESSIVE REGISTRATION WIZARD FORM
  // ==========================================
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center gap-2.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold">
            <Shield className="w-3.5 h-3.5" />
            <span>Eastern Coalfields Limited • Land & Revenue Official Portal</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            ECL Employee Self-Registration
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto">
            Self-registration for Unit, Area, and Corporate HQ (L&RE) Officers & Personnel.
          </p>
          <div className="pt-1">
            <Link
              href="/login"
              className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3 h-3" />
              Already registered? Return to Login
            </Link>
          </div>
        </div>

        {/* 4-Step Progress Indicator */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3 py-2">
          {[
            { num: 1, label: 'Identity & Scope', short: 'Identity' },
            { num: 2, label: 'Contact OTP', short: 'Contact' },
            { num: 3, label: 'Credentials', short: 'Security' },
            { num: 4, label: 'Review & Submit', short: 'Review' },
          ].map((step) => {
            const isActive = currentStep === step.num
            const isCompleted = currentStep > step.num
            return (
              <div
                key={step.num}
                className={cn(
                  'flex flex-col items-center p-2 rounded-xl border text-center transition-all',
                  isActive
                    ? 'bg-card border-primary ring-2 ring-primary/20 shadow-xs'
                    : isCompleted
                    ? 'bg-primary/5 border-primary/30 text-primary'
                    : 'bg-muted/40 border-border text-muted-foreground'
                )}
              >
                <div
                  className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-1',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : isCompleted
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5" /> : step.num}
                </div>
                <span className="text-[11px] font-semibold hidden sm:inline">{step.label}</span>
                <span className="text-[10px] font-medium sm:hidden">{step.short}</span>
              </div>
            )
          })}
        </div>

        {/* Main Wizard Form Card */}
        <Card className="border-border shadow-md bg-card">
          {/* ========================================================= */}
          {/* STEP 1: OFFICIAL IDENTITY & DESIGNATION / LOCATION */}
          {/* ========================================================= */}
          {currentStep === 1 && (
            <>
              <CardHeader className="border-b border-border/50 pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <User className="w-5 h-5 text-primary" />
                  Official Identity & Designation
                </CardTitle>
                <CardDescription className="text-xs">
                  Enter your official employment details and select your designation to automatically infer organizational jurisdiction.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-6 space-y-5">
                {/* Full Name & Employee ID */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      Full Legal Name <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Ramesh Kumar"
                        className="pl-9 h-10 text-sm"
                        maxLength={100}
                      />
                    </div>
                    <span className="text-[11px] text-muted-foreground">As recorded in ECL service book</span>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      ECL EIS / Employee ID <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <BadgeCheck className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={employeeId}
                        onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
                        placeholder="e.g. ECL10482"
                        className="pl-9 h-10 font-mono text-sm uppercase tracking-wider"
                        maxLength={32}
                      />
                    </div>
                    <span className="text-[11px] text-muted-foreground">Alphanumeric Staff / EIS Number</span>
                  </div>
                </div>

                {/* Designation Dropdown */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Official Designation <span className="text-destructive">*</span>
                  </Label>
                  <select
                    value={designation}
                    onChange={(e) => handleDesignationChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <option value="">-- Select Official Designation --</option>
                    <optgroup label="Unit / Colliery Level (Requires Area & Colliery)">
                      {UNIT_DESIGNATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Area Office Level (Requires Area)">
                      {AREA_DESIGNATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Corporate HQ Level (L&RE Department - ADR DEC-56)">
                      {HQ_DESIGNATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {/* Live Scope Inference Badge */}
                {designation && inferredScope && (
                  <div className="rounded-xl p-3.5 border transition-all animate-in fade-in duration-200">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        {inferredScope === 'UNIT' && (
                          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <Pickaxe className="w-4 h-4" />
                          </div>
                        )}
                        {inferredScope === 'AREA' && (
                          <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                            <Building2 className="w-4 h-4" />
                          </div>
                        )}
                        {inferredScope === 'HQ' && (
                          <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                            <Landmark className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                            Inferred Scope Level
                          </span>
                          <span className="text-xs font-semibold text-foreground">
                            {inferredScope === 'UNIT' && 'Unit Level Scope (Mine / Colliery Operational Scope)'}
                            {inferredScope === 'AREA' && 'Area Level Scope (Area Office Scope)'}
                            {inferredScope === 'HQ' && 'Corporate HQ Scope (Land & Revenue Department Only - ADR DEC-56)'}
                          </span>
                        </div>
                      </div>

                      <Badge
                        className={cn(
                          'text-xs font-semibold px-2.5 py-0.5',
                          inferredScope === 'UNIT' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
                          inferredScope === 'AREA' && 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
                          inferredScope === 'HQ' && 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30'
                        )}
                      >
                        {inferredScope}
                      </Badge>
                    </div>
                  </div>
                )}

                {/* Cascading Location Selectors */}
                {inferredScope && (
                  <div className="space-y-4 pt-2 border-t border-border/50">
                    {inferredScope === 'HQ' ? (
                      <Alert className="border-indigo-500/30 bg-indigo-500/5 text-indigo-900 dark:text-indigo-200">
                        <Landmark className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <AlertDescription className="text-xs">
                          <strong>Corporate Headquarters (L&RE Department, Sanctoria).</strong> Area & Colliery are not applicable for Corporate HQ level officers.
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Area Selector */}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium flex items-center justify-between">
                            <span>
                              Posting Area <span className="text-destructive">*</span>
                            </span>
                            {loadingAreas && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                          </Label>
                          <select
                            value={areaCd}
                            onChange={(e) => {
                              setAreaCd(e.target.value)
                              setMineCd('')
                            }}
                            disabled={loadingAreas}
                            className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
                          >
                            <option value="">-- Select Operational Area --</option>
                            {areas.map((area) => (
                              <option key={area.value} value={area.value}>
                                {area.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Mine Selector (UNIT Scope Only) */}
                        {inferredScope === 'UNIT' ? (
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium flex items-center justify-between">
                              <span>
                                Colliery / Unit <span className="text-destructive">*</span>
                              </span>
                              {loadingMines && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                            </Label>
                            <select
                              value={mineCd}
                              onChange={(e) => setMineCd(e.target.value)}
                              disabled={!areaCd || loadingMines}
                              className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              <option value="">
                                {!areaCd ? '-- Select Area first --' : '-- Select Colliery / Mine --'}
                              </option>
                              {mines.map((mine) => (
                                <option key={mine.value} value={mine.value}>
                                  {mine.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-muted-foreground">
                              Colliery / Unit Jurisdiction
                            </Label>
                            <div className="h-10 px-3 rounded-md border border-input bg-muted/40 text-xs flex items-center text-muted-foreground">
                              Area-wide posting (all mines in this Area)
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>

              <CardFooter className="bg-muted/10 border-t border-border/50 p-4 flex justify-between">
                <span className="text-xs text-muted-foreground">Step 1 of 4</span>
                <Button
                  onClick={() => setCurrentStep(2)}
                  disabled={!isStep1Valid}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs"
                >
                  Continue to Contact Verification
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </CardFooter>
            </>
          )}

          {/* ========================================================= */}
          {/* STEP 2: DUAL CONTACT VERIFICATION (EMAIL & MOBILE OTP)   */}
          {/* ========================================================= */}
          {currentStep === 2 && (
            <>
              <CardHeader className="border-b border-border/50 pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-primary" />
                  Official Contact Verification (Dual OTP)
                </CardTitle>
                <CardDescription className="text-xs">
                  In accordance with CIL cyber-security policy, both your official email address and mobile number must be verified via one-time passwords.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-6 space-y-6">
                {/* Official Email Verification Card */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-primary" />
                      Official Email Address <span className="text-destructive">*</span>
                    </Label>
                    {emailVerified && (
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px] gap-1 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={emailVerified}
                      placeholder="e.g. officer.name@easterncoal.gov.in"
                      className="h-10 text-sm flex-1 font-mono"
                    />
                    {!emailVerified && (
                      <Button
                        type="button"
                        onClick={handleSendEmailOtp}
                        disabled={emailSending || !email || emailCooldown > 0}
                        variant="outline"
                        className="h-10 text-xs shrink-0 font-medium"
                      >
                        {emailSending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        {emailCooldown > 0
                          ? `Resend in ${emailCooldown}s`
                          : emailOtpSent
                          ? 'Resend OTP'
                          : 'Send Email OTP'}
                      </Button>
                    )}
                  </div>

                  {/* Dev OTP Helper */}
                  {emailDevOtp && !emailVerified && (
                    <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-700 dark:text-amber-400 flex items-center justify-between">
                      <span>[TEST / DEV ENVIRONMENT OTP]</span>
                      <strong className="tracking-widest text-xs bg-amber-500/20 px-2 py-0.5 rounded">
                        {emailDevOtp}
                      </strong>
                    </div>
                  )}

                  {/* Email OTP Input Row */}
                  {emailOtpSent && !emailVerified && (
                    <div className="p-3 rounded-lg bg-muted/40 border border-border/80 space-y-2 animate-in fade-in duration-150">
                      <Label className="text-xs text-muted-foreground">Enter 6-digit Email Verification OTP</Label>
                      <div className="flex gap-2">
                        <Input
                          value={emailOtp}
                          onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="• • • • • •"
                          maxLength={6}
                          className="h-10 text-center font-mono font-bold tracking-[0.4em] text-base w-40"
                        />
                        <Button
                          type="button"
                          onClick={handleVerifyEmailOtp}
                          disabled={emailVerifying || emailOtp.length !== 6}
                          className="h-10 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {emailVerifying ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Check className="w-3.5 h-3.5 mr-1" />}
                          Verify Email
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Official Mobile Verification Card */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <Phone className="w-4 h-4 text-primary" />
                      Official Mobile Number <span className="text-destructive">*</span>
                    </Label>
                    {mobileVerified && (
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px] gap-1 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                        +91
                      </span>
                      <Input
                        type="tel"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        disabled={mobileVerified}
                        placeholder="9876543210"
                        maxLength={10}
                        className="pl-12 h-10 text-sm font-mono tracking-wider"
                      />
                    </div>
                    {!mobileVerified && (
                      <Button
                        type="button"
                        onClick={handleSendMobileOtp}
                        disabled={mobileSending || mobile.length !== 10 || mobileCooldown > 0}
                        variant="outline"
                        className="h-10 text-xs shrink-0 font-medium"
                      >
                        {mobileSending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        {mobileCooldown > 0
                          ? `Resend in ${mobileCooldown}s`
                          : mobileOtpSent
                          ? 'Resend OTP'
                          : 'Send Mobile OTP'}
                      </Button>
                    )}
                  </div>

                  {/* Dev OTP Helper */}
                  {mobileDevOtp && !mobileVerified && (
                    <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-700 dark:text-amber-400 flex items-center justify-between">
                      <span>[TEST / DEV ENVIRONMENT OTP]</span>
                      <strong className="tracking-widest text-xs bg-amber-500/20 px-2 py-0.5 rounded">
                        {mobileDevOtp}
                      </strong>
                    </div>
                  )}

                  {/* Mobile OTP Input Row */}
                  {mobileOtpSent && !mobileVerified && (
                    <div className="p-3 rounded-lg bg-muted/40 border border-border/80 space-y-2 animate-in fade-in duration-150">
                      <Label className="text-xs text-muted-foreground">Enter 6-digit Mobile Verification OTP</Label>
                      <div className="flex gap-2">
                        <Input
                          value={mobileOtp}
                          onChange={(e) => setMobileOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="• • • • • •"
                          maxLength={6}
                          className="h-10 text-center font-mono font-bold tracking-[0.4em] text-base w-40"
                        />
                        <Button
                          type="button"
                          onClick={handleVerifyMobileOtp}
                          disabled={mobileVerifying || mobileOtp.length !== 6}
                          className="h-10 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {mobileVerifying ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Check className="w-3.5 h-3.5 mr-1" />}
                          Verify Mobile
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>

              <CardFooter className="bg-muted/10 border-t border-border/50 p-4 flex justify-between">
                <Button
                  variant="outline"
                  onClick={() => setCurrentStep(1)}
                  className="gap-2 text-xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Identity
                </Button>
                <Button
                  onClick={() => setCurrentStep(3)}
                  disabled={!isStep2Valid}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs"
                >
                  Continue to Credentials
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </CardFooter>
            </>
          )}

          {/* ========================================================= */}
          {/* STEP 3: ACCOUNT CREDENTIALS & CAPTCHA SECURITY           */}
          {/* ========================================================= */}
          {currentStep === 3 && (
            <>
              <CardHeader className="border-b border-border/50 pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Lock className="w-5 h-5 text-primary" />
                  Account Credentials & Anti-Bot Verification
                </CardTitle>
                <CardDescription className="text-xs">
                  Create a unique username and strong enterprise password, and solve the security challenge.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-6 space-y-5">
                {/* Username Input */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Username <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="e.g. ramesh_k or rkumar104"
                      className="pl-9 h-10 font-mono text-sm"
                      maxLength={64}
                    />
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    3-64 characters, letters, numbers, underscores, dashes, or dots
                  </span>
                </div>

                {/* Password & Confirm Password */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Password */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      Password <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="pl-9 pr-9 h-10 text-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      Confirm Password <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="pl-9 pr-9 h-10 text-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Password Strength Checklist */}
                <div className="p-3 rounded-lg bg-muted/40 border border-border/80 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Password Security Checklist:</span>
                    {passwordChecks.allValid && passwordChecks.isMatched ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Meets Enterprise Policy
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-[11px]">
                        {passwordChecks.score}/5 requirements satisfied
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className={cn('flex items-center gap-1.5', passwordChecks.hasMinLength ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.hasMinLength ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>Min. 8 characters</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5', passwordChecks.hasLower ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.hasLower ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>1 lowercase letter</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5', passwordChecks.hasUpper ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.hasUpper ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>1 UPPERCASE letter</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5', passwordChecks.hasNumber ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.hasNumber ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>1 numerical digit</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5', passwordChecks.hasSpecial ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.hasSpecial ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>1 special character</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5', passwordChecks.isMatched ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground')}>
                      {passwordChecks.isMatched ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                      <span>Passwords match</span>
                    </div>
                  </div>
                </div>

                {/* Clean Architecture CAPTCHA Component */}
                <div className="pt-2">
                  <Captcha
                    purpose="ecl-registration"
                    consumeOnVerify={false}
                    onVerified={(id, solution) => {
                      setCaptchaId(id)
                      setCaptchaSolution(solution || '')
                    }}
                  />
                </div>
              </CardContent>

              <CardFooter className="bg-muted/10 border-t border-border/50 p-4 flex justify-between">
                <Button
                  variant="outline"
                  onClick={() => setCurrentStep(2)}
                  className="gap-2 text-xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Contact OTP
                </Button>
                <Button
                  onClick={() => setCurrentStep(4)}
                  disabled={!isStep3Valid}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs"
                >
                  Proceed to Review
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </CardFooter>
            </>
          )}

          {/* ========================================================= */}
          {/* STEP 4: REVIEW & FINAL SUBMISSION STATE                  */}
          {/* ========================================================= */}
          {currentStep === 4 && (
            <>
              <CardHeader className="border-b border-border/50 pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-primary" />
                  Review Registration Application
                </CardTitle>
                <CardDescription className="text-xs">
                  Please review your details carefully before submitting for administrative verification.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-6 space-y-6">
                {/* Details Review Grid */}
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-border/50 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Official Bio-Data & Jurisdiction
                    </span>
                    <Badge
                      className={cn(
                        'text-xs font-semibold px-2 py-0.5',
                        inferredScope === 'UNIT' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
                        inferredScope === 'AREA' && 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
                        inferredScope === 'HQ' && 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30'
                      )}
                    >
                      {inferredScope} SCOPE
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Employee Name</span>
                      <span className="font-semibold text-foreground text-sm">{name}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">EIS / Employee ID</span>
                      <span className="font-mono font-bold text-foreground text-sm">{employeeId.toUpperCase()}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Designation</span>
                      <span className="font-semibold text-foreground">{designation}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Assigned Organization Scope</span>
                      <span className="font-semibold text-foreground">
                        {inferredScope === 'UNIT' && 'Unit Level Scope (Colliery / Mine)'}
                        {inferredScope === 'AREA' && 'Area Level Scope (Area HQ Office)'}
                        {inferredScope === 'HQ' && 'Corporate HQ Scope (L&RE Department)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Posting Area</span>
                      <span className="text-foreground font-medium">{selectedAreaLabel}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Posting Mine / Unit</span>
                      <span className="text-foreground font-medium">{selectedMineLabel}</span>
                    </div>
                  </div>

                  <div className="border-t border-border/50 pt-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-2">
                      Verified Contacts & Login Handle
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Official Email</span>
                        <div className="flex items-center gap-1 font-mono text-foreground">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">{email}</span>
                        </div>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Official Mobile</span>
                        <div className="flex items-center gap-1 font-mono text-foreground">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>+91 {mobile}</span>
                        </div>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Chosen Username</span>
                        <span className="font-mono font-bold text-primary">{username}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Declaration Checkbox */}
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-2">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={declared}
                      onChange={(e) => setDeclared(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                    />
                    <span className="text-xs text-muted-foreground leading-relaxed">
                      I solemnly affirm that the details entered above belong to my official service records at Eastern Coalfields Limited.
                      I understand that false declarations or unauthorized registrations are strictly prohibited under the CIL IT Security Policy.
                    </span>
                  </label>
                </div>
              </CardContent>

              <CardFooter className="bg-muted/10 border-t border-border/50 p-4 flex justify-between items-center">
                <Button
                  variant="outline"
                  onClick={() => setCurrentStep(3)}
                  disabled={isSubmitting}
                  className="gap-2 text-xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Credentials
                </Button>

                <Button
                  onClick={handleSubmitRegistration}
                  disabled={isSubmitting || !declared}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md px-6"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Submitting Application...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Submit Official Registration
                    </>
                  )}
                </Button>
              </CardFooter>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
