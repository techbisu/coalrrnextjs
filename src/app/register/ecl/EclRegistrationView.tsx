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
  Pencil,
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { AreaSelect, MineSelect } from '@/shared/components/coalrr/selects'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/shared/components/ui/input-otp'

export interface EclRegistrationViewProps {
  isEmbedded?: boolean
  onBackToLogin?: () => void
}

export function EclRegistrationView({ isEmbedded = false, onBackToLogin }: EclRegistrationViewProps = {}) {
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
  const [selectedAreaName, setSelectedAreaName] = React.useState('')
  const [selectedMineName, setSelectedMineName] = React.useState('')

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
  const [step2CaptchaProof, setStep2CaptchaProof] = React.useState<{ id: string; solution: string } | null>(null)
  const [step2CaptchaNonce, setStep2CaptchaNonce] = React.useState(0)

  // Section 3: Credentials & CAPTCHA State
  const [username, setUsername] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirmPassword, setConfirmPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [captchaId, setCaptchaId] = React.useState('')
  const [captchaSolution, setCaptchaSolution] = React.useState('')
  const [step3CaptchaNonce, setStep3CaptchaNonce] = React.useState(0)

  // Section 4: Submission & Success State
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isSubmitted, setIsSubmitted] = React.useState(false)
  const [declared, setDeclared] = React.useState(false)

  // Scope inference
  const inferredScope: ScopeLevel | null = React.useMemo(() => {
    return inferScopeFromDesignation(designation)
  }, [designation])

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
    setAreaCd('')
    setMineCd('')
    setSelectedAreaName('')
    setSelectedMineName('')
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

  // Reset verification states if user edits contact after sending OTP
  const handleResetEmailVerification = () => {
    setEmailOtpSent(false)
    setEmailOtp('')
    setEmailSessionId('')
    setEmailDevOtp(null)
    setEmailCooldown(0)
    setEmailVerified(false)
    setEmailOtpToken('')
  }

  const handleResetMobileVerification = () => {
    setMobileOtpSent(false)
    setMobileOtp('')
    setMobileSessionId('')
    setMobileDevOtp(null)
    setMobileCooldown(0)
    setMobileVerified(false)
    setMobileOtpToken('')
  }

  const handleEmailChange = (val: string) => {
    setEmail(val)
    if (emailOtpSent || emailVerified) {
      handleResetEmailVerification()
    }
  }

  const handleMobileChange = (val: string) => {
    const cleaned = val.replace(/\D/g, '').slice(0, 10)
    setMobile(cleaned)
    if (mobileOtpSent || mobileVerified) {
      handleResetMobileVerification()
    }
  }

  const resetStep2Captcha = React.useCallback(() => {
    setStep2CaptchaProof(null)
    setStep2CaptchaNonce((n) => n + 1)
  }, [])

  // Handlers for Email OTP
  const handleSendEmailOtp = async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid official email address.')
      return
    }
    if (!step2CaptchaProof) {
      toast.error(t('captcha.complete_required', 'Please complete the security check'))
      return
    }

    setEmailSending(true)
    setEmailDevOtp(null)
    try {
      const res = await fetch('/api/auth/register/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact: email.trim().toLowerCase(),
          type: 'email',
          captcha_id: step2CaptchaProof.id,
          captcha_solution: step2CaptchaProof.solution,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status !== 429) {
        resetStep2Captcha()
      }
      if (!res.ok) {
        throw new Error(
          data.error ||
            (res.status === 429
              ? 'Too many OTP requests. Please wait a minute.'
              : 'Failed to send verification code')
        )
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
      const data = await res.json().catch(() => ({}))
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
    if (!step2CaptchaProof) {
      toast.error(t('captcha.complete_required', 'Please complete the security check'))
      return
    }

    setMobileSending(true)
    setMobileDevOtp(null)
    try {
      const res = await fetch('/api/auth/register/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact: cleanMobile,
          type: 'mobile',
          captcha_id: step2CaptchaProof.id,
          captcha_solution: step2CaptchaProof.solution,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status !== 429) {
        resetStep2Captcha()
      }
      if (!res.ok) {
        throw new Error(
          data.error ||
            (res.status === 429
              ? 'Too many OTP requests. Please wait a minute.'
              : 'Failed to send mobile OTP')
        )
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
      const data = await res.json().catch(() => ({}))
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

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status !== 429 && !String(data.error || '').startsWith('Validation failed:')) {
          setCaptchaId('')
          setCaptchaSolution('')
          setStep3CaptchaNonce((n) => n + 1)
        }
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
    return selectedAreaName || areaCd || 'None'
  }, [inferredScope, selectedAreaName, areaCd])

  const selectedMineLabel = React.useMemo(() => {
    if (inferredScope === 'HQ') return 'Not Applicable'
    if (inferredScope === 'AREA') return 'Area Jurisdiction (All Mines)'
    return selectedMineName || mineCd || 'None'
  }, [inferredScope, selectedMineName, mineCd])

  // ==========================================
  // SUCCESS SCREEN (ACKNOWLEDGMENT RECEIPT)
  // ==========================================
  if (isSubmitted) {
    const successContent = (
      <div className="space-y-3.5 text-center">
        {onBackToLogin && (
          <div className="flex items-center justify-start">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBackToLogin}
              className="h-9 text-xs text-muted-foreground hover:text-foreground gap-1 px-2 -ml-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Login
            </Button>
          </div>
        )}

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-500/15 text-success-600 dark:text-success-400">
          <ShieldCheck className="h-7 w-7" />
        </div>

        <div className="space-y-1">
          <h3 className="text-lg font-bold tracking-tight text-foreground">
            Registration Application Submitted
          </h3>
          <p className="text-xs text-muted-foreground">
            Eastern Coalfields Limited Enterprise Official Registration Portal
          </p>
          <div className="pt-0.5">
            <Badge variant="outline" className="text-xs text-warning-600 dark:text-warning-400 border-warning-500/30 bg-warning-500/10">
              <Clock className="w-3 h-3 mr-1 animate-pulse" />
              Pending Administrative Review
            </Badge>
          </div>
        </div>

        <Alert className="bg-warning-500/10 border-warning-500/30 text-warning-900 dark:text-warning-200 text-left">
          <Info className="h-4 w-4 text-warning-600 dark:text-warning-400 shrink-0" />
          <AlertDescription className="text-xs leading-relaxed">
            Your registration is placed in the Administrative Verification Queue. Account activation requires physical credential verification by an authorized System Administrator.
          </AlertDescription>
        </Alert>

        <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5 text-xs text-left">
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">Employee Full Name</span>
            <span className="font-semibold text-foreground">{name}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">EIS / Employee ID</span>
            <span className="font-mono font-bold text-foreground">{employeeId.toUpperCase()}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">Designation</span>
            <span className="font-semibold text-foreground">{designation}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">Posting Location</span>
            <span className="text-foreground">{selectedMineLabel !== 'None' ? `${selectedMineLabel}, ${selectedAreaLabel}` : selectedAreaLabel}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">Official Email</span>
            <span className="font-mono text-foreground">{email}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border/40">
            <span className="text-muted-foreground">Official Mobile</span>
            <span className="font-mono text-foreground">+91 {mobile}</span>
          </div>
          <div className="flex justify-between items-center py-1">
            <span className="text-muted-foreground">Username</span>
            <span className="font-mono font-bold text-primary">{username}</span>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            onClick={() => {
              if (onBackToLogin) {
                onBackToLogin()
              } else {
                router.push('/login')
              }
            }}
            className="flex-1 h-10 gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
          >
            <ArrowRight className="w-4 h-4" />
            Return to ECL Login Portal
          </Button>
          <Button
            variant="outline"
            onClick={() => window.print()}
            className="h-10 text-xs shrink-0 px-3"
          >
            Print
          </Button>
        </div>
      </div>
    )

    if (isEmbedded) {
      return successContent
    }

    return (
      <div className="min-h-screen bg-muted-50 dark:bg-muted-950 py-10 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
        <div className="max-w-md w-full rounded-2xl border border-border/60 bg-card p-6 sm:p-8 shadow-2xl">
          {successContent}
        </div>
      </div>
    )
  }

  // ==========================================
  // PROGRESSIVE REGISTRATION WIZARD FORM
  // ==========================================
  const wizardContent = (
    <div className="space-y-4">
      {/* Header with Title & Back to Login */}
      <div className="flex items-center justify-between pb-0.5">
        <div>
          <h3 className="text-base font-bold text-foreground">ECL Officer Self-Registration</h3>
          <p className="text-xs text-muted-foreground">Self-registration for Unit, Area & Corporate HQ Officers</p>
        </div>
        {onBackToLogin ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBackToLogin}
            className="h-9 text-xs text-muted-foreground hover:text-foreground gap-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Login
          </Button>
        ) : (
          <Link
            href="/login"
            className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3 h-3" />
            Already registered? Return to Login
          </Link>
        )}
      </div>

      {/* 4-Step Stepper (Compact Pill Style matching Citizen AuthView) */}
      <div className="relative flex items-center justify-between rounded-xl bg-primary/5 dark:bg-primary/10 p-1.5 sm:p-2 border border-primary/20">
        {[
          { num: 1, label: 'Identity' },
          { num: 2, label: 'Contact' },
          { num: 3, label: 'Security' },
          { num: 4, label: 'Review' },
        ].map((step, idx) => (
          <React.Fragment key={step.num}>
            {idx > 0 && (
              <div className={cn('h-0.5 flex-1 mx-1 rounded-full', currentStep > idx ? 'bg-primary' : 'bg-muted')} />
            )}
            <div
              className={cn(
                'flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold transition-all',
                currentStep === step.num
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : currentStep > step.num
                  ? 'text-primary font-bold'
                  : 'text-muted-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 items-center justify-center rounded-full text-xs',
                  currentStep === step.num
                    ? 'bg-black/10 dark:bg-white/20'
                    : currentStep > step.num
                    ? 'bg-primary/20'
                    : 'bg-muted'
                )}
              >
                {currentStep > step.num ? <Check className="h-2.5 w-2.5" /> : step.num}
              </span>
              <span className="text-xs font-semibold">{step.label}</span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {/* Step Callout Banner matching Citizen AuthView */}
      <div className="rounded-xl border border-primary/20 bg-primary/5 dark:bg-primary/10 p-2.5 sm:p-3 flex items-start gap-2.5">
        <div className="p-1.5 rounded-lg bg-primary text-primary-foreground shrink-0 mt-0.5 shadow-xs">
          {currentStep === 1 && <User className="h-3.5 w-3.5" />}
          {currentStep === 2 && <ShieldCheck className="h-3.5 w-3.5" />}
          {currentStep === 3 && <Lock className="h-3.5 w-3.5" />}
          {currentStep === 4 && <BadgeCheck className="h-3.5 w-3.5" />}
        </div>
        <div>
          <h4 className="text-xs font-bold text-foreground">
            {currentStep === 1 && 'Official Identity & Designation'}
            {currentStep === 2 && 'Dual Contact Verification (OTP)'}
            {currentStep === 3 && 'Account Credentials & Security'}
            {currentStep === 4 && 'Review Registration Application'}
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            {currentStep === 1 && 'Enter official employment details and select designation to automatically infer organizational jurisdiction.'}
            {currentStep === 2 && 'In accordance with CIL cyber-security policy, verify both your official email address and mobile number.'}
            {currentStep === 3 && 'Create a unique username and strong enterprise password, and solve the security challenge.'}
            {currentStep === 4 && 'Please review your details carefully before submitting for administrative verification.'}
          </p>
        </div>
      </div>

      {/* ========================================================= */}
      {/* STEP 1: OFFICIAL IDENTITY & DESIGNATION / LOCATION */}
      {/* ========================================================= */}
      {currentStep === 1 && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs font-medium">
              Full Legal Name <span className="text-destructive">*</span>
            </Label>
            <div className="relative mt-1">
              <User className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className="pl-9 h-10 text-sm"
                maxLength={100}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium">
              ECL EIS / Employee ID <span className="text-destructive">*</span>
            </Label>
            <div className="relative mt-1">
              <BadgeCheck className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
                placeholder="e.g. ECL10482"
                className="pl-9 h-10 font-mono text-sm uppercase tracking-wider"
                maxLength={32}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium">
              Official Designation <span className="text-destructive">*</span>
            </Label>
            <div className="relative mt-1">
              <Select value={designation} onValueChange={(val) => handleDesignationChange(val)}>
                <SelectTrigger className="w-full h-10 bg-background text-sm">
                  <SelectValue placeholder="-- Select Official Designation --" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectGroup>
                    <SelectLabel className="text-xs font-bold text-muted-foreground">Unit / Colliery Level</SelectLabel>
                    {UNIT_DESIGNATIONS.map((d) => (
                      <SelectItem key={d} value={d} className="text-xs">
                        {d}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel className="text-xs font-bold text-muted-foreground">Area Office Level</SelectLabel>
                    {AREA_DESIGNATIONS.map((d) => (
                      <SelectItem key={d} value={d} className="text-xs">
                        {d}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel className="text-xs font-bold text-muted-foreground">Corporate HQ Level (L&RE)</SelectLabel>
                    {HQ_DESIGNATIONS.map((d) => (
                      <SelectItem key={d} value={d} className="text-xs">
                        {d}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Cascading Location Selectors with Reusable Master Dropdowns */}
          {inferredScope === 'HQ' && (
            <Alert className="border-info-500/30 bg-info-500/5 text-info-900 dark:text-info-200">
              <Landmark className="h-4 w-4 text-info-600 dark:text-info-400 shrink-0" />
              <AlertDescription className="text-xs">
                <strong>Corporate Headquarters (L&RE Department, Sanctoria).</strong> Area & Colliery are not applicable for Corporate HQ level officers.
              </AlertDescription>
            </Alert>
          )}

          {inferredScope === 'AREA' && (
            <div className="space-y-1">
              <Label className="text-xs font-medium">
                Posting Area <span className="text-destructive">*</span>
              </Label>
              <AreaSelect
                value={areaCd}
                onChange={(val, opt) => {
                  const v = Array.isArray(val) ? val[0] || '' : (val as string) || ''
                  setAreaCd(v)
                  setMineCd('')
                  setSelectedMineName('')
                  if (opt && !Array.isArray(opt)) {
                    setSelectedAreaName(opt.label)
                  } else {
                    setSelectedAreaName('')
                  }
                }}
                ignoreScope={true}
                placeholder="Select Operational Area..."
                className="w-full"
              />
            </div>
          )}

          {inferredScope === 'UNIT' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium">
                  Posting Area <span className="text-destructive">*</span>
                </Label>
                <AreaSelect
                  value={areaCd}
                  onChange={(val, opt) => {
                    const v = Array.isArray(val) ? val[0] || '' : (val as string) || ''
                    setAreaCd(v)
                    setMineCd('')
                    setSelectedMineName('')
                    if (opt && !Array.isArray(opt)) {
                      setSelectedAreaName(opt.label)
                    } else {
                      setSelectedAreaName('')
                    }
                  }}
                  ignoreScope={true}
                  placeholder="Select Operational Area..."
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">
                  Colliery / Unit <span className="text-destructive">*</span>
                </Label>
                <MineSelect
                  areaCd={areaCd}
                  value={mineCd}
                  onChange={(val, opt) => {
                    const v = Array.isArray(val) ? val[0] || '' : (val as string) || ''
                    setMineCd(v)
                    if (opt && !Array.isArray(opt)) {
                      setSelectedMineName(opt.label)
                    } else {
                      setSelectedMineName('')
                    }
                  }}
                  ignoreScope={true}
                  disabled={!areaCd}
                  placeholder={!areaCd ? 'Select Area first...' : 'Select Colliery / Mine...'}
                  className="w-full"
                />
              </div>
            </div>
          )}

          <Button
            type="button"
            onClick={() => setCurrentStep(2)}
            disabled={!isStep1Valid}
            className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
          >
            Continue to Contact Verification
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>

          <p className="text-center text-xs text-muted-foreground pt-1">
            Already registered?{' '}
            <button
              type="button"
              onClick={onBackToLogin || (() => router.push('/login'))}
              className="font-bold text-primary hover:underline cursor-pointer"
            >
              Sign in to ECL Portal
            </button>
          </p>
        </div>
      )}

      {/* ========================================================= */}
      {/* STEP 2: DUAL CONTACT VERIFICATION (EMAIL & MOBILE OTP)   */}
      {/* ========================================================= */}
      {currentStep === 2 && (
        <div className="space-y-3.5">
          {(!emailVerified || !mobileVerified) && (
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
              <Captcha
                key={step2CaptchaNonce}
                purpose="ecl-registration-otp"
                consumeOnVerify={false}
                onVerified={(id, solution) => {
                  setStep2CaptchaProof({ id, solution })
                }}
              />
            </div>
          )}

          {/* Email Verification Card */}
          <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-primary" />
                Official Email Address <span className="text-destructive">*</span>
              </Label>
              {emailVerified ? (
                <Badge className="bg-success-500/15 text-success-700 dark:text-success-400 border-success-500/30 text-xs gap-1 font-semibold py-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </Badge>
              ) : emailOtpSent ? (
                <button
                  type="button"
                  onClick={handleResetEmailVerification}
                  className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  Edit Email
                </button>
              ) : null}
            </div>

            <div className="flex gap-2">
              <Input
                type="email"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                disabled={emailVerified}
                placeholder="officer@easterncoal.gov.in"
                className="h-10 text-sm flex-1 font-mono"
              />
              {!emailVerified && !emailOtpSent && (
                <Button
                  type="button"
                  onClick={handleSendEmailOtp}
                  disabled={emailSending || !email || emailCooldown > 0 || !step2CaptchaProof}
                  variant="outline"
                  className="h-10 text-xs shrink-0 font-medium"
                >
                  {emailSending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
                  {emailCooldown > 0 ? `${emailCooldown}s` : 'Send OTP'}
                </Button>
              )}
            </div>

            {emailDevOtp && !emailVerified && (
              <div className="p-2 rounded-md bg-warning-500/10 border border-warning-500/30 text-xs font-mono text-warning-700 dark:text-warning-400 flex items-center justify-between">
                <span>[DEV OTP]</span>
                <strong className="tracking-widest text-xs bg-warning-500/20 px-2 py-0.5 rounded">{emailDevOtp}</strong>
              </div>
            )}

            {emailOtpSent && !emailVerified && (
              <div className="p-3 rounded-lg bg-background border border-primary/30 space-y-2.5 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Enter 6-digit Email Verification Code
                  </Label>
                  <button
                    type="button"
                    onClick={handleResetEmailVerification}
                    className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    Wrong email? Edit
                  </button>
                </div>

                <div className="flex justify-center py-1">
                  <InputOTP
                    maxLength={6}
                    value={emailOtp}
                    onChange={(val) => setEmailOtp(val)}
                    autoFocus
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={1} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={2} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={3} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={4} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={5} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleSendEmailOtp}
                    disabled={emailSending || emailCooldown > 0 || !step2CaptchaProof}
                    className="h-9 text-xs text-muted-foreground hover:text-primary gap-1 px-2"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {emailCooldown > 0 ? `Resend (${emailCooldown}s)` : 'Resend Code'}
                  </Button>
                  <Button
                    type="button"
                    onClick={handleVerifyEmailOtp}
                    disabled={emailVerifying || emailOtp.length !== 6}
                    className="h-9 px-4 text-xs font-semibold bg-success-600 hover:bg-success-700 text-white shadow-xs"
                  >
                    {emailVerifying ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Check className="w-3 h-3 mr-1" />}
                    Verify Code
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Verification Card */}
          <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-primary" />
                Official Mobile Number <span className="text-destructive">*</span>
              </Label>
              {mobileVerified ? (
                <Badge className="bg-success-500/15 text-success-700 dark:text-success-400 border-success-500/30 text-xs gap-1 font-semibold py-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </Badge>
              ) : mobileOtpSent ? (
                <button
                  type="button"
                  onClick={handleResetMobileVerification}
                  className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  Edit Mobile
                </button>
              ) : null}
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  +91
                </span>
                <Input
                  type="tel"
                  value={mobile}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  disabled={mobileVerified}
                  placeholder="9876543210"
                  maxLength={10}
                  className="pl-12 h-10 text-sm font-mono tracking-wider"
                />
              </div>
              {!mobileVerified && !mobileOtpSent && (
                <Button
                  type="button"
                  onClick={handleSendMobileOtp}
                  disabled={mobileSending || mobile.length !== 10 || mobileCooldown > 0 || !step2CaptchaProof}
                  variant="outline"
                  className="h-10 text-xs shrink-0 font-medium"
                >
                  {mobileSending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
                  {mobileCooldown > 0 ? `${mobileCooldown}s` : 'Send OTP'}
                </Button>
              )}
            </div>

            {mobileDevOtp && !mobileVerified && (
              <div className="p-2 rounded-md bg-warning-500/10 border border-warning-500/30 text-xs font-mono text-warning-700 dark:text-warning-400 flex items-center justify-between">
                <span>[DEV OTP]</span>
                <strong className="tracking-widest text-xs bg-warning-500/20 px-2 py-0.5 rounded">{mobileDevOtp}</strong>
              </div>
            )}

            {mobileOtpSent && !mobileVerified && (
              <div className="p-3 rounded-lg bg-background border border-primary/30 space-y-2.5 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Enter 6-digit Mobile Verification Code
                  </Label>
                  <button
                    type="button"
                    onClick={handleResetMobileVerification}
                    className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    Wrong number? Edit
                  </button>
                </div>

                <div className="flex justify-center py-1">
                  <InputOTP
                    maxLength={6}
                    value={mobileOtp}
                    onChange={(val) => setMobileOtp(val)}
                    autoFocus
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={1} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={2} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={3} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={4} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={5} className="w-8 h-10 text-base font-bold bg-muted/30 border-border focus:border-primary" />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleSendMobileOtp}
                    disabled={mobileSending || mobileCooldown > 0 || !step2CaptchaProof}
                    className="h-9 text-xs text-muted-foreground hover:text-primary gap-1 px-2"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {mobileCooldown > 0 ? `Resend (${mobileCooldown}s)` : 'Resend Code'}
                  </Button>
                  <Button
                    type="button"
                    onClick={handleVerifyMobileOtp}
                    disabled={mobileVerifying || mobileOtp.length !== 6}
                    className="h-9 px-4 text-xs font-semibold bg-success-600 hover:bg-success-700 text-white shadow-xs"
                  >
                    {mobileVerifying ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Check className="w-3 h-3 mr-1" />}
                    Verify Code
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCurrentStep(1)}
              className="flex-1 h-10"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Back to Identity
            </Button>
            <Button
              type="button"
              onClick={() => setCurrentStep(3)}
              disabled={!isStep2Valid}
              className="flex-2 h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
            >
              Continue to Credentials
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* STEP 3: ACCOUNT CREDENTIALS & CAPTCHA SECURITY           */}
      {/* ========================================================= */}
      {currentStep === 3 && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs font-medium">
              Username <span className="text-destructive">*</span>
            </Label>
            <div className="relative mt-1">
              <User className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="e.g. ramesh_k or rkumar104"
                className="pl-9 h-10 font-mono text-sm"
                maxLength={64}
              />
            </div>
            <span className="text-xs text-muted-foreground">3-64 characters, letters, numbers, underscores, dots</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-medium">
                Password <span className="text-destructive">*</span>
              </Label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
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
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium">
                Confirm Password <span className="text-destructive">*</span>
              </Label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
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
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Password Security Checklist */}
          <div className="p-2.5 rounded-lg bg-muted/30 border border-border/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Password Security:</span>
              {passwordChecks.allValid && passwordChecks.isMatched ? (
                <span className="text-success-600 dark:text-success-400 font-bold flex items-center gap-1 text-xs">
                  <Check className="w-3 h-3" /> Meets Policy
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">
                  {passwordChecks.score}/5 requirements satisfied
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs">
              <div className={cn('flex items-center gap-1', passwordChecks.hasMinLength ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.hasMinLength ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>Min. 8 chars</span>
              </div>
              <div className={cn('flex items-center gap-1', passwordChecks.hasLower ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.hasLower ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>1 lowercase</span>
              </div>
              <div className={cn('flex items-center gap-1', passwordChecks.hasUpper ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.hasUpper ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>1 uppercase</span>
              </div>
              <div className={cn('flex items-center gap-1', passwordChecks.hasNumber ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.hasNumber ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>1 number</span>
              </div>
              <div className={cn('flex items-center gap-1', passwordChecks.hasSpecial ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.hasSpecial ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>1 special char</span>
              </div>
              <div className={cn('flex items-center gap-1', passwordChecks.isMatched ? 'text-success-600 dark:text-success-400 font-medium' : 'text-muted-foreground')}>
                {passwordChecks.isMatched ? <Check className="w-3 h-3 text-success-500" /> : <X className="w-3 h-3 text-muted-foreground/60" />}
                <span>Passwords match</span>
              </div>
            </div>
          </div>

          {/* Clean Architecture CAPTCHA Component */}
          <div className="pt-1">
            <Captcha
              key={step3CaptchaNonce}
              purpose="ecl-registration"
              consumeOnVerify={false}
              onVerified={(id, solution) => {
                setCaptchaId(id)
                setCaptchaSolution(solution || '')
              }}
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCurrentStep(2)}
              className="flex-1 h-10"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Back to Contact OTP
            </Button>
            <Button
              type="button"
              onClick={() => setCurrentStep(4)}
              disabled={!isStep3Valid}
              className="flex-2 h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
            >
              Proceed to Review
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* STEP 4: REVIEW & FINAL SUBMISSION STATE                  */}
      {/* ========================================================= */}
      {currentStep === 4 && (
        <div className="space-y-3.5">
          <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between items-center py-1 border-b border-border/40">
              <span className="text-muted-foreground">Employee Full Name</span>
              <span className="font-semibold text-foreground">{name}</span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border/40">
              <span className="text-muted-foreground">EIS / Employee ID</span>
              <span className="font-mono font-bold text-foreground">{employeeId.toUpperCase()}</span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border/40">
              <span className="text-muted-foreground">Official Designation</span>
              <span className="font-semibold text-foreground">{designation}</span>
            </div>
            {inferredScope !== 'HQ' && (
              <>
                <div className="flex justify-between items-center py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Posting Area</span>
                  <span className="font-medium text-foreground">{selectedAreaLabel}</span>
                </div>
                {inferredScope === 'UNIT' && (
                  <div className="flex justify-between items-center py-1 border-b border-border/40">
                    <span className="text-muted-foreground">Posting Mine / Unit</span>
                    <span className="font-medium text-foreground">{selectedMineLabel}</span>
                  </div>
                )}
              </>
            )}
            <div className="flex justify-between items-center py-1 border-b border-border/40">
              <span className="text-muted-foreground">Official Email</span>
              <span className="font-mono text-foreground">{email}</span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border/40">
              <span className="text-muted-foreground">Official Mobile</span>
              <span className="font-mono text-foreground">+91 {mobile}</span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-muted-foreground">Chosen Username</span>
              <span className="font-mono font-bold text-primary">{username}</span>
            </div>
          </div>

          {/* Declaration Checkbox */}
          <Label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none rounded-lg p-2 hover:bg-muted/40 transition">
            <input
              type="checkbox"
              checked={declared}
              onChange={(e) => setDeclared(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary accent-primary"
            />
            <span className="text-xs leading-relaxed">
              I solemnly affirm that the details entered above belong to my official service records at Eastern Coalfields Limited.
            </span>
          </Label>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCurrentStep(3)}
              disabled={isSubmitting}
              className="flex-1 h-10"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Back to Credentials
            </Button>
            <Button
              type="button"
              onClick={handleSubmitRegistration}
              disabled={isSubmitting || !declared}
              className="flex-2 h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  Submitting...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  Submit Official Registration
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  )

  if (isEmbedded) {
    return wizardContent
  }

  return (
    <div className="min-h-screen bg-muted-50 dark:bg-muted-950 py-8 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
      <div className="max-w-xl w-full rounded-2xl border border-border/60 bg-card p-6 sm:p-8 shadow-2xl">
        {wizardContent}
      </div>
    </div>
  )
}
