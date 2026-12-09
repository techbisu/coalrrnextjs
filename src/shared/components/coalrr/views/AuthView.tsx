'use client'

import * as React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useUiState } from '@/providers/UiStateProvider'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import { Mountain, ShieldCheck, Users, Mail, Phone, Lock, Fingerprint, Loader2, CheckCircle2, ArrowRight, Building2, Smartphone, CreditCard, Sun, Moon, UserPlus } from 'lucide-react'
import { useTheme } from 'next-themes'
import { LanguageSwitcher } from '@/localization/components/LanguageSwitcher'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'
import { IndiaFlag } from '@/shared/components/coalrr/IndiaFlag'
import { Captcha } from '@/modules/captcha/components/Captcha'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/shared/components/ui/input-otp'
import { motion, AnimatePresence } from 'framer-motion'
import { EclRegistrationView } from '@/app/register/ecl/EclRegistrationView'

type Portal = 'ecl' | 'public'
type Mode = 'login' | 'register'

export function AuthView() {
  const t = useAppTranslation('auth')
  const { resolvedTheme, setTheme } = useTheme()
  const searchParams = useSearchParams()
  const portalParam = searchParams.get('portal')
  const tabParam = searchParams.get('tab')
  const initialPortal: Portal = portalParam === 'public' || tabParam === 'citizen' ? 'public' : 'ecl'
  const [portal, setPortal] = React.useState<Portal>(initialPortal)

  React.useEffect(() => {
    if (portalParam === 'public' || tabParam === 'citizen') {
      setPortal('public')
    } else if (portalParam === 'ecl') {
      setPortal('ecl')
    }
  }, [portalParam, tabParam])
  const [mode, setMode] = React.useState<Mode>('login')
  const [loading, setLoading] = React.useState(false)
  const { setView } = useUiState()
  const [eclForm, setEclForm] = React.useState({ email: '', password: '' })
  const [regForm, setRegForm] = React.useState({ aadhaarNumber: '', name: '', mobile: '', plot_id: '', otp: '' })
  const [otpRequested, setOtpRequested] = React.useState(false)
  const [pubForm, setPubForm] = React.useState({ mobile: '', otp: '' })
  const [pubOtpRequested, setPubOtpRequested] = React.useState(false)
  const [eclCaptchaVerified, setEclCaptchaVerified] = React.useState(false)
  // The login route validates the captcha itself, so the proof has to travel
  // with the credentials rather than being consumed by the widget.
  const [eclCaptchaProof, setEclCaptchaProof] = React.useState<{ id: string; solution: string } | null>(null)
  // Remounting the widget is the only way to force a fresh challenge after the
  // server has spent the current one.
  const [eclCaptchaNonce, setEclCaptchaNonce] = React.useState(0)
  const [regCaptchaVerified, setRegCaptchaVerified] = React.useState(false)
  const [pubCaptchaVerified, setPubCaptchaVerified] = React.useState(false)

  // OTP & Reset Flow State
  const [authStep, setAuthStep] = React.useState<'credentials' | 'otp' | 'forget-password' | 'ecl-register'>('credentials')
  const [sessionId, setSessionId] = React.useState<string | null>(null)
  const [otpValue, setOtpValue] = React.useState('')
  const [resending, setResending] = React.useState(false)
  const [expiresIn, setExpiresIn] = React.useState(600)
  const [resendCooldown, setResendCooldown] = React.useState(30)
  const [showResendCaptcha, setShowResendCaptcha] = React.useState(false)
  const [resendCaptchaProof, setResendCaptchaProof] = React.useState<{ id: string; solution: string } | null>(null)
  const [resendCaptchaNonce, setResendCaptchaNonce] = React.useState(0)

  // Citizen 3-Step Registration State
  const [citizenStep, setCitizenStep] = React.useState<1 | 2 | 3>(1)
  const [citMobile, setCitMobile] = React.useState('')
  const [citOtp, setCitOtp] = React.useState('')
  const [citOtpSent, setCitOtpSent] = React.useState(false)
  const [citSessionId, setCitSessionId] = React.useState('')
  const [citPan, setCitPan] = React.useState('')
  const [citDob, setCitDob] = React.useState('')
  const [citLegalName, setCitLegalName] = React.useState('')
  const [citFatherHusband, setCitFatherHusband] = React.useState('')
  const [citGender, setCitGender] = React.useState('')
  const [citReadOnlyFields, setCitReadOnlyFields] = React.useState<string[]>([])
  const [citKycSource, setCitKycSource] = React.useState('Income Tax / Land Record')
  const [citConfirmed, setCitConfirmed] = React.useState(true)

  // Captcha states for citizen registration steps
  const [citStep1Captcha, setCitStep1Captcha] = React.useState(false)
  const [citStep2Captcha, setCitStep2Captcha] = React.useState(false)
  const [citStep3Captcha, setCitStep3Captcha] = React.useState(false)

  // Step 1: Send OTP for Citizen
  const handleSendCitizenOtp = async () => {
    if (citMobile.length !== 10) {
      toast.error('Please enter a valid 10-digit mobile number')
      return
    }
    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: citMobile, mode: 'register' }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to send OTP')
      setCitSessionId(data.sessionId)
      if (data.requireOtp === false) {
        setCitizenStep(2)
        toast.success(data.message || 'Mobile verified! Proceed with PAN & DOB')
      } else {
        setCitOtpSent(true)
        toast.success(
          data.message || 'OTP sent to your mobile number',
          data.devOtp
            ? { description: `[TEST/DEV] OTP is: ${data.devOtp}`, duration: 15000 }
            : undefined
        )
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to send OTP')
    } finally {
      setLoading(false)
    }
  }

  // Step 1.2: Verify OTP
  const handleVerifyCitizenOtp = async () => {
    if (!citOtp.trim()) {
      toast.error('Please enter the OTP')
      return
    }
    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: citSessionId,
          otp: citOtp.trim(),
          dpdp_consent: true,
          dpdp_consent_version: '2023.1',
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Invalid OTP')

      if (data.kyc_required) {
        setCitizenStep(2)
        toast.success('Mobile verified! Proceed with PAN & DOB')
      } else {
        toast.success('Welcome back!')
        window.location.href = '/citizen'
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Invalid OTP')
    } finally {
      setLoading(false)
    }
  }

  // Step 2: KYC Lookup
  const handleCitizenKycLookup = async () => {
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(citPan)) {
      toast.error('Please enter a valid 10-digit PAN (e.g. ABCDE1234F)')
      return
    }
    if (!citDob) {
      toast.error('Please select Date of Birth')
      return
    }
    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/kyc-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pan_number: citPan, dob: citDob }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'KYC lookup failed')
      setCitLegalName(data.legal_name || '')
      setCitFatherHusband(data.father_husband_name || '')
      setCitGender(data.gender || '')
      const roFields = data.read_only_fields || (data.is_service_verified ? ['name', 'father_husband_name', 'gender'] : [])
      setCitReadOnlyFields(roFields)
      setCitKycSource(
        data.source === 'LAND_RECORDS'
          ? 'Land Records & KYC Database'
          : data.source === 'CITIZEN_ACCOUNT'
          ? 'Citizen KYC Database'
          : data.is_service_verified
          ? 'Income Tax / NSDL PAN Service'
          : 'Manual Verification'
      )
      setCitizenStep(3)
      toast.success(data.matched || data.is_service_verified ? 'KYC Record found!' : 'PAN verified. Please enter details.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'KYC verification failed')
    } finally {
      setLoading(false)
    }
  }

  // Step 3: Final Register
  const handleCitizenFinalRegister = async () => {
    if (!citLegalName.trim()) {
      toast.error('Please enter your Full Legal Name')
      return
    }
    if (!citConfirmed) {
      toast.error('Please confirm your identity to proceed')
      return
    }
    setLoading(true)
    try {
      const r = await fetch('/api/citizen/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: citSessionId,
          otp: citOtp || '000000',
          pan_number: citPan,
          dob: citDob,
          full_name: citLegalName.trim(),
          father_husband_name: citFatherHusband.trim() || undefined,
          gender: citGender || undefined,
          consent_text: 'I confirm that the provided name, father/husband name, gender, PAN, DOB and mobile details are accurate and belong to me as per official records.',
          dpdp_consent: citConfirmed,
          dpdp_consent_version: '2023.1',
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Registration failed')

      toast.success(data.message || 'Registration successful!')
      window.location.href = '/citizen'
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  React.useEffect(() => {
    let timer: NodeJS.Timeout
    if (authStep === 'otp') {
      timer = setInterval(() => {
        setExpiresIn(prev => (prev > 0 ? prev - 1 : 0))
        setResendCooldown(prev => (prev > 0 ? prev - 1 : 0))
      }, 1000)
    }
    return () => clearInterval(timer)
  }, [authStep, sessionId])

  const queryClient = useQueryClient()

  const submitCredentials = async () => {
    if (portal === 'ecl' && !eclCaptchaProof) {
      toast.error(t('captcha.complete_required', 'Please complete the security check'))
      return
    }
    setLoading(true)
    try {
      if (portal === 'ecl') {
        const r = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            portal: 'ecl',
            email: eclForm.email,
            password: eclForm.password,
            captcha_id: eclCaptchaProof?.id,
            captcha_solution: eclCaptchaProof?.solution,
          }),
        })
        const data = await r.json()
        if (!r.ok) {
          // The server consumes the challenge when it validates it, so a failure
          // after that point leaves the widget showing a spent "passed" state.
          const message = String(data.error || '')
          if (/captcha/i.test(message)) {
            setEclCaptchaVerified(false)
            setEclCaptchaProof(null)
            setEclCaptchaNonce((n) => n + 1)
          }
          throw new Error(message)
        }

        if (data.requireOtp) {
          setSessionId(data.sessionId)
          setExpiresIn(600)
          setResendCooldown(30)
          setAuthStep('otp')
          toast.success(
            data.message,
            data.devOtp
              ? { description: `[TEST/DEV] OTP is: ${data.devOtp}`, duration: 15000 }
              : undefined
          )
        } else {
          await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
          toast.success(data.message); setView('dashboard')
        }
      } else if (mode === 'register') {
        const r = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(regForm) })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)
        await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
        toast.success(data.message); setView('form-i-wizard')
      } else {
        // Citizen login (public portal, mode='login') — use citizen auth endpoint
        const r = await fetch('/api/citizen/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mobile: pubForm.mobile, mode: 'login' }),
        })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || 'Authentication failed')

        if (data.requireOtp) {
          setSessionId(data.sessionId)
          setExpiresIn(600)
          setResendCooldown(30)
          setAuthStep('otp')
          toast.success(
            data.message || 'OTP sent',
            data.devOtp
              ? { description: `[TEST/DEV] OTP is: ${data.devOtp}`, duration: 15000 }
              : undefined
          )
        } else {
          await queryClient.invalidateQueries({ queryKey: ['citizen', 'me'] })
          toast.success(data.message || 'Welcome back!')
          window.location.href = '/citizen'
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Authentication failed')
    } finally { setLoading(false) }
  }

  const submitOTP = async () => {
    if (!sessionId) return
    setLoading(true)
    try {
      if (portal === 'public') {
        // Citizen OTP — use citizen verify endpoint, set cookie on response, hard-navigate
        const r = await fetch('/api/citizen/auth/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            otp: otpValue,
            dpdp_consent: true,
            dpdp_consent_version: '2023.1',
          }),
        })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)
        toast.success('Welcome!')
        window.location.href = '/citizen'
      } else {
        // Enterprise ECL OTP
        const r = await fetch('/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, otp: otpValue }) })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)
        await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
        toast.success(data.message)
        setView('dashboard')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'OTP Verification failed')
    } finally { setLoading(false) }
  }

  const handleResendOTP = async () => {
    if (!sessionId || resendCooldown > 0) return
    if (!resendCaptchaProof) {
      setShowResendCaptcha(true)
      return
    }
    setResending(true)
    try {
      const r = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          captcha_id: resendCaptchaProof.id,
          captcha_solution: resendCaptchaProof.solution,
        }),
      })
      const data = await r.json()
      if (!r.ok) {
        if (/captcha/i.test(String(data.error || ''))) {
          setResendCaptchaProof(null)
          setResendCaptchaNonce((n) => n + 1)
        }
        throw new Error(data.error)
      }
      toast.success(
        data.message,
        data.devOtp
          ? { description: `[TEST/DEV] Resent OTP is: ${data.devOtp}`, duration: 15000 }
          : undefined
      )
      setResendCooldown(30)
      setShowResendCaptcha(false)
      setResendCaptchaProof(null)
      setResendCaptchaNonce((n) => n + 1)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to resend OTP')
    } finally { setResending(false) }
  }

  const submitForgetPassword = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/auth/forget-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: eclForm.email })
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error)
      toast.success(data.message)
      setAuthStep('credentials')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to request password reset')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center lg:justify-end p-4 sm:p-6 lg:p-12 xl:pr-24 bg-background [scrollbar-gutter:stable]">
      {/* Fixed Viewport-Locked SVG Background (immune to card height changes) */}
      <div className="fixed inset-0 z-0 pointer-events-none select-none hidden lg:block overflow-hidden">
        <Image
          src="/assets/img/coalrr_login_bg.svg"
          alt="COALRR Background"
          fill
          priority
          unoptimized
          className="object-contain object-left"
        />
      </div>

      {/* Floating Auth Card Column on the Right Side */}
      <div className="relative z-10 w-full max-w-md my-auto flex flex-col gap-2.5">
        {/* Top Controls: Language Switcher & Theme Switcher (Vertically aligned with login card right side spacing) */}
        <div className="flex items-center justify-end gap-2">
          <LanguageSwitcher compact />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-11 w-11 sm:h-8 sm:w-8 rounded-md bg-card/80 backdrop-blur-xs border-border/60 text-muted-foreground hover:text-foreground shrink-0 shadow-xs"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme"
            title="Toggle theme"
          >
            <Sun className="h-4 w-4 hidden dark:block" />
            <Moon className="h-4 w-4 block dark:hidden" />
          </Button>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card/95 backdrop-blur-md p-6 sm:p-8 shadow-2xl overflow-hidden transition-all duration-200">
          <AnimatePresence mode="wait">
            {authStep === 'credentials' && (
              <motion.div
                key="credentials"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-1.5 border border-border/40">
                  <button
                    onClick={() => setPortal('ecl')}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all duration-200',
                      portal === 'ecl'
                        ? 'bg-background text-primary shadow-sm border border-primary/20'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
                    )}
                  >
                    <Building2 className="h-4 w-4 text-primary" /> {t('portal_ecl', 'ECL Official Portal')}
                  </button>
                  <button
                    onClick={() => setPortal('public')}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all duration-200',
                      portal === 'public'
                        ? 'bg-background text-primary shadow-sm border border-primary/20'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
                    )}
                  >
                    <Users className="h-4 w-4 text-primary" /> {t('portal_public', 'Public Citizen')}
                  </button>
                </div>

                {portal === 'public' && (
                  <div className="mb-5 flex items-center p-1 rounded-lg bg-primary/5 dark:bg-primary/10 border border-primary/20 gap-1">
                    <button
                      onClick={() => setMode('login')}
                      className={cn(
                        'flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-all duration-150',
                        mode === 'login'
                          ? 'bg-primary text-primary-foreground shadow-sm font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Phone className="h-3.5 w-3.5" /> {t('citizen_login', 'Citizen Login')}
                    </button>
                    <button
                      onClick={() => setMode('register')}
                      className={cn(
                        'flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-all duration-150',
                        mode === 'register'
                          ? 'bg-primary text-primary-foreground shadow-sm font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <CreditCard className="h-3.5 w-3.5" /> {t('citizen_register', 'New Registration')}
                    </button>
                  </div>
                )}

                {portal === 'ecl' && (
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">{t('official_email', 'Official Email')}</Label>
                      <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input type="email" value={eclForm.email} onChange={(e) => setEclForm({ ...eclForm, email: e.target.value })} placeholder="unit@coalrr.gov.in" className="pl-9" />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">{t('password', 'Password')}</Label>
                        <button type="button" onClick={() => setAuthStep('forget-password')} className="text-xs text-primary hover:underline">{t('forgot_password', 'Forgot password?')}</button>
                      </div>
                      <div className="relative mt-1">
                        <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input type="password" value={eclForm.password} onChange={(e) => setEclForm({ ...eclForm, password: e.target.value })} placeholder="••••••••" className="pl-9" onKeyDown={(e) => e.key === 'Enter' && submitCredentials()} />
                      </div>
                    </div>
                    {process.env.NODE_ENV !== 'production' && (
                      <Alert className="border-info-soft bg-info-soft">
                        <ShieldCheck className="h-4 w-4 text-info-soft-foreground" />
                        <AlertDescription className="text-xs text-info-soft-foreground"><strong>Demo credentials:</strong> password <code className="rounded bg-card px-1">demo1234</code> for all seeded officers.</AlertDescription>
                      </Alert>
                    )}
                    <Captcha
                      key={eclCaptchaNonce}
                      purpose="ecl-login"
                      consumeOnVerify={false}
                      onVerified={(captchaId, solution) => {
                        setEclCaptchaProof({ id: captchaId, solution })
                        setEclCaptchaVerified(true)
                      }}
                    />
                    <Button onClick={submitCredentials} disabled={loading || !eclForm.email || !eclForm.password || !eclCaptchaVerified} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md">
                      {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldCheck className="h-4 w-4 mr-2" />} {t('sign_in_ecl', 'Sign in to ECL Portal')}
                    </Button>
                                        <div className="pt-2 text-center">
                      <p className="text-xs text-muted-foreground">
                        New ECL Officer?{' '}
                        <button
                          type="button"
                          onClick={() => setAuthStep('ecl-register')}
                          className="font-semibold text-primary underline underline-offset-2 hover:text-primary/80 cursor-pointer"
                        >
                          Self-Register Official Account
                        </button>
                      </p>
                    </div>
                  </div>
                )}

                {portal === 'public' && mode === 'register' && (
                  <div className="space-y-4">
                    {/* Stepper indicator */}
                    <div className="relative flex items-center justify-between rounded-xl bg-primary/5 dark:bg-primary/10 p-2 border border-primary/20">
                      <div className={cn(
                        'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all',
                        citizenStep === 1
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : citizenStep > 1
                          ? 'text-primary'
                          : 'text-muted-foreground'
                      )}>
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-black/10 dark:bg-white/20 text-xs">1</span>
                        <span>{t('step_mobile', 'Mobile')}</span>
                      </div>

                      <div className={cn('h-0.5 flex-1 mx-1 rounded-full', citizenStep > 1 ? 'bg-primary' : 'bg-muted')} />

                      <div className={cn(
                        'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all',
                        citizenStep === 2
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : citizenStep > 2
                          ? 'text-primary'
                          : 'text-muted-foreground'
                      )}>
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-black/10 dark:bg-white/20 text-xs">2</span>
                        <span>{t('step_pan_dob', 'PAN & DOB')}</span>
                      </div>

                      <div className={cn('h-0.5 flex-1 mx-1 rounded-full', citizenStep > 2 ? 'bg-primary' : 'bg-muted')} />

                      <div className={cn(
                        'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all',
                        citizenStep === 3
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'text-muted-foreground'
                      )}>
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-black/10 dark:bg-white/20 text-xs">3</span>
                        <span>{t('step_confirm', 'Confirm')}</span>
                      </div>
                    </div>

                    {/* SUB-STEP 1: MOBILE & OTP */}
                    {citizenStep === 1 && (
                      <div className="space-y-3.5">
                        <div className="rounded-xl border border-primary/20 bg-primary/5 dark:bg-primary/10 p-3 flex items-start gap-2.5">
                          <div className="p-1.5 rounded-lg bg-primary text-primary-foreground shrink-0 mt-0.5 shadow-xs">
                            <Smartphone className="h-4 w-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{t('mobile_verification', 'Mobile Verification')}</h4>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {t('mobile_desc', 'Enter your active 10-digit mobile number to receive an instant authentication OTP.')}
                            </p>
                          </div>
                        </div>

                        <div>
                          <Label className="text-xs font-medium">{t('mobile_number', 'Mobile Number')}</Label>
                          <div className="relative mt-1">
                            <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs font-bold text-foreground pointer-events-none pr-2 border-r border-border">
                              <IndiaFlag />
                              <span>+91</span>
                            </div>
                            <Input
                              value={citMobile}
                              onChange={(e) => setCitMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                              placeholder="9876543210"
                              className="pl-20 text-sm font-medium tracking-wide h-10"
                              maxLength={10}
                            />
                          </div>
                          <div className="flex justify-between items-center text-xs text-muted-foreground mt-1">
                            <span>{t('digits_required', '10 digits required')}</span>
                            <span>{citMobile.length}/10</span>
                          </div>
                        </div>

                        {citOtpSent && (
                          <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 animate-in fade-in duration-200">
                            <div className="flex justify-between items-center">
                              <Label className="text-xs font-semibold text-foreground">{t('enter_received_otp', 'Enter Received OTP')}</Label>
                              <span className="text-xs font-mono text-primary bg-primary/10 px-1.5 py-0.5 rounded">{t('sent_to_mobile', { mobile: citMobile }, `Sent to +91 ${citMobile}`)}</span>
                            </div>
                            <Input
                              value={citOtp}
                              onChange={(e) => setCitOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                              placeholder="• • • • • •"
                              className="font-mono text-center tracking-widest text-lg h-10 font-bold bg-background border-primary/30 focus-visible:ring-primary"
                              maxLength={8}
                              autoFocus
                            />
                          </div>
                        )}

                        <Captcha purpose="public-register-step1" onVerified={() => setCitStep1Captcha(true)} />

                        {!citOtpSent ? (
                          <Button
                            type="button"
                            onClick={handleSendCitizenOtp}
                            disabled={loading || citMobile.length !== 10 || !citStep1Captcha}
                            className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
                          >
                            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Smartphone className="h-4 w-4 mr-2" />}
                            {t('send_otp_btn', 'Send Verification OTP')}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            onClick={handleVerifyCitizenOtp}
                            disabled={loading || !citOtp || !citStep1Captcha}
                            className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
                          >
                            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                            {t('verify_otp_continue', 'Verify OTP & Continue')}
                          </Button>
                        )}
                      </div>
                    )}

                    {/* SUB-STEP 2: PAN & DOB INPUT */}
                    {citizenStep === 2 && (
                      <div className="space-y-3.5">
                        <div className="flex justify-between items-center text-xs px-3 py-2 rounded-xl bg-primary/5 border border-primary/20">
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                            <span className="text-muted-foreground">{t('verified_mobile', 'Verified Mobile:')}</span>
                            <span className="font-bold text-foreground">+91 {citMobile}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCitOtpSent(false)
                              setCitOtp('')
                              setCitizenStep(1)
                            }}
                            className="text-xs text-primary hover:underline font-semibold"
                          >
                            {t('edit', 'Edit')}
                          </button>
                        </div>

                        {/* Simulated PAN Card Container */}
                        <div className="rounded-xl border border-info-300/80 bg-gradient-to-br from-sky-50/80 via-background to-sky-100/30 dark:border-info-900/60 dark:from-sky-950/30 dark:to-background p-3.5 shadow-sm space-y-3">
                          <div className="flex items-center justify-between border-b border-info-200 dark:border-info-900/40 pb-2">
                            <div className="flex items-center gap-2">
                              <CreditCard className="h-4 w-4 text-info-600" />
                              <span className="text-xs font-bold tracking-wider uppercase text-info-900 dark:text-info-300">{t('itd_pan', 'Income Tax Department PAN')}</span>
                            </div>
                            <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-info-200/70 dark:bg-info-900/60 text-info-900 dark:text-info-200 font-bold">{t('govt_of_india', 'GOVT OF INDIA')}</span>
                          </div>

                          <div>
                            <Label className="text-xs font-semibold text-foreground">{t('pan_label', 'Permanent Account Number (PAN)')}</Label>
                            <Input
                              value={citPan}
                              onChange={(e) => setCitPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                              placeholder="ABCDE1234F"
                              className="font-mono uppercase tracking-widest text-base font-bold mt-1 bg-background"
                              maxLength={10}
                            />
                            <p className="text-xs text-muted-foreground mt-0.5">{t('pan_format_hint', 'Format: 5 letters, 4 numbers, 1 letter (e.g. ABCDE1234F)')}</p>
                          </div>

                          <div>
                            <Label className="text-xs font-semibold text-foreground">{t('dob_label', 'Date of Birth (DOB as per PAN)')}</Label>
                            <Input
                              type="date"
                              value={citDob}
                              onChange={(e) => setCitDob(e.target.value)}
                              className="mt-1 block w-full bg-background"
                            />
                          </div>
                        </div>

                        <Captcha purpose="public-register-step2" onVerified={() => setCitStep2Captcha(true)} />

                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCitizenStep(1)}
                            className="flex-1 h-10"
                          >
                            {t('btn_back', 'Back')}
                          </Button>
                          <Button
                            type="button"
                            onClick={handleCitizenKycLookup}
                            disabled={loading || citPan.length !== 10 || !citDob || !citStep2Captcha}
                            className="flex-2 h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
                          >
                            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                            {t('fetch_kyc_btn', 'Fetch Official KYC Record')}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* SUB-STEP 3: CONFIRMATION SCREEN */}
                    {citizenStep === 3 && (
                      <div className="space-y-3.5">
                        <div className="rounded-xl border border-primary/20 bg-primary/5 dark:bg-primary/10 p-3 flex items-start gap-2.5">
                          <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{t('kyc_verified_title', 'KYC Verified Successfully')}</h4>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {citKycSource ? `Verified via ${citKycSource}` : t('kyc_verified_desc', 'Official Land Records & ITD database match found.')}
                            </p>
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between items-center">
                            <Label className="text-xs font-semibold">{t('legal_full_name', 'Legal Full Name')}</Label>
                            {citReadOnlyFields.includes('name') && (
                              <span className="text-xs text-primary bg-primary/10 font-bold px-1.5 py-0.5 rounded border border-primary/20">
                                {t('verified_via_pan', 'Verified via PAN')}
                              </span>
                            )}
                          </div>
                          <Input
                            value={citLegalName}
                            onChange={(e) => setCitLegalName(e.target.value)}
                            placeholder={t('enter_legal_name', 'Enter your full legal name')}
                            readOnly={citReadOnlyFields.includes('name')}
                            className={cn(
                              'mt-1 font-semibold text-sm h-10',
                              citReadOnlyFields.includes('name')
                                ? 'bg-muted/70 cursor-not-allowed border-primary/30 text-foreground'
                                : 'bg-background'
                            )}
                            required
                          />
                        </div>

                        <div>
                          <div className="flex justify-between items-center">
                            <Label className="text-xs font-semibold">{t('father_husband_name', 'Father / Husband Name')}</Label>
                            {citReadOnlyFields.includes('father_husband_name') && (
                              <span className="text-xs text-primary bg-primary/10 font-bold px-1.5 py-0.5 rounded border border-primary/20">
                                {t('verified_via_pan', 'Verified via PAN')}
                              </span>
                            )}
                          </div>
                          <Input
                            value={citFatherHusband}
                            onChange={(e) => setCitFatherHusband(e.target.value)}
                            placeholder={t('enter_father_husband', 'Enter father or husband name')}
                            readOnly={citReadOnlyFields.includes('father_husband_name')}
                            className={cn(
                              'mt-1 font-semibold text-sm h-10',
                              citReadOnlyFields.includes('father_husband_name')
                                ? 'bg-muted/70 cursor-not-allowed border-primary/30 text-foreground'
                                : 'bg-background'
                            )}
                          />
                        </div>

                        <div>
                          <div className="flex justify-between items-center">
                            <Label className="text-xs font-semibold">{t('gender', 'Gender')}</Label>
                            {citReadOnlyFields.includes('gender') && (
                              <span className="text-xs text-primary bg-primary/10 font-bold px-1.5 py-0.5 rounded border border-primary/20">
                                {t('verified_via_pan', 'Verified via PAN')}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 mt-1">
                            {[
                              { label: t('gender_male', 'Male'), val: 'M' },
                              { label: t('gender_female', 'Female'), val: 'F' },
                              { label: t('gender_other', 'Other'), val: 'O' },
                            ].map((g) => {
                              const isSelected = citGender === g.val || citGender?.toUpperCase() === g.label.toUpperCase()
                              const isReadOnly = citReadOnlyFields.includes('gender')
                              return (
                                <button
                                  key={g.val}
                                  type="button"
                                  disabled={isReadOnly}
                                  onClick={() => !isReadOnly && setCitGender(g.val)}
                                  className={cn(
                                    'py-2 px-3 text-xs font-semibold rounded-lg border transition-all text-center',
                                    isSelected
                                      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                      : 'bg-background text-foreground border-border hover:border-primary/50',
                                    isReadOnly && !isSelected ? 'opacity-50 cursor-not-allowed' : '',
                                    isReadOnly && isSelected ? 'cursor-not-allowed' : 'cursor-pointer'
                                  )}
                                >
                                  {g.label}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs space-y-2">
                          <div className="flex justify-between items-center py-1 border-b border-border/40">
                            <span className="text-muted-foreground">{t('pan_summary', 'Permanent Account Number (PAN):')}</span>
                            <span className="font-mono font-bold tracking-wider text-foreground">{citPan}</span>
                          </div>
                          <div className="flex justify-between items-center py-1 border-b border-border/40">
                            <span className="text-muted-foreground">{t('dob_summary', 'Date of Birth:')}</span>
                            <span className="font-semibold text-foreground">{citDob}</span>
                          </div>
                          <div className="flex justify-between items-center py-1">
                            <span className="text-muted-foreground">{t('verified_mobile', 'Verified Mobile:')}</span>
                            <span className="font-bold text-foreground">+91 {citMobile}</span>
                          </div>
                        </div>

                        <Label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none rounded-lg p-2 hover:bg-muted/40 transition">
                          <input
                            type="checkbox"
                            checked={citConfirmed}
                            onChange={(e) => setCitConfirmed(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary accent-primary"
                          />
                          <span className="text-xs leading-relaxed">
                            {t('dpdp_declaration', 'I declare under DPDP Act that the PAN, Date of Birth, and mobile number provided are true, correct, and belong to me.')}
                          </span>
                        </Label>

                        <Captcha purpose="public-register-step3" onVerified={() => setCitStep3Captcha(true)} />

                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCitizenStep(2)}
                            disabled={loading}
                            className="flex-1 h-10"
                          >
                            {t('btn_back', 'Back')}
                          </Button>
                          <Button
                            type="button"
                            onClick={handleCitizenFinalRegister}
                            disabled={loading || !citLegalName.trim() || !citConfirmed || !citStep3Captcha}
                            className="flex-2 h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
                          >
                            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                            {t('confirm_register_btn', 'Confirm & Register')}
                          </Button>
                        </div>
                      </div>
                    )}

                    <p className="text-center text-xs text-muted-foreground pt-1">
                      {t('already_have_account', 'Already have an account?')}{' '}
                      <button
                        type="button"
                        onClick={() => setMode('login')}
                        className="font-bold text-primary hover:underline cursor-pointer"
                      >
                        {t('sign_in_mobile_otp', 'Sign In with Mobile OTP')}
                      </button>
                    </p>
                  </div>
                )}

                {portal === 'public' && mode === 'login' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-primary/20 bg-primary/5 dark:bg-primary/10 p-3 flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-primary text-primary-foreground shrink-0 mt-0.5 shadow-xs">
                        <Smartphone className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-foreground">{t('public_citizen_login', 'Public Citizen Login')}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {t('citizen_login_desc', 'Enter your registered 10-digit mobile number to log in via one-time password (OTP).')}
                        </p>
                      </div>
                    </div>

                    <div>
                      <Label className="text-xs font-medium">{t('registered_mobile_number', 'Registered Mobile Number')}</Label>
                      <div className="relative mt-1">
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs font-bold text-foreground pointer-events-none pr-2 border-r border-border">
                          <IndiaFlag />
                          <span>+91</span>
                        </div>
                        <Input
                          value={pubForm.mobile}
                          onChange={(e) => setPubForm({ ...pubForm, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                          placeholder="9876543210"
                          className="pl-20 text-sm font-medium tracking-wide h-10"
                          maxLength={10}
                          autoFocus
                          onKeyDown={(e) => e.key === 'Enter' && pubForm.mobile.length === 10 && pubCaptchaVerified && submitCredentials()}
                        />
                      </div>
                      <div className="flex justify-between items-center text-xs text-muted-foreground mt-1">
                        <span>{t('direct_otp_auth', 'Direct OTP authentication')}</span>
                        <span>{pubForm.mobile.length}/10</span>
                      </div>
                    </div>

                    <Captcha purpose="public-login" onVerified={() => setPubCaptchaVerified(true)} />

                    <Button
                      onClick={submitCredentials}
                      disabled={loading || pubForm.mobile.length !== 10 || !pubCaptchaVerified}
                      className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                      {t('continue_to_otp', 'Continue to OTP')}
                    </Button>

                    <div className="rounded-xl border border-border/60 bg-muted/20 p-2.5 text-center">
                      <p className="text-xs text-muted-foreground">
                        {t('new_citizen_prompt', 'New land owner / citizen?')}{' '}
                        <button
                          type="button"
                          onClick={() => setMode('register')}
                          className="font-bold text-primary hover:underline cursor-pointer"
                        >
                          {t('register_3_steps', 'Register in 3 easy steps')}
                        </button>
                      </p>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
            
            {authStep === 'forget-password' && (
              <motion.div
                key="forget-password"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <div className="text-center space-y-1">
                  <h3 className="text-lg font-medium text-foreground">{t('reset_password_title', 'Reset Password')}</h3>
                  <p className="text-xs text-muted-foreground">{t('reset_password_desc', 'Enter your email to receive a password reset link.')}</p>
                </div>
                <div className="space-y-3 mt-4">
                  <div>
                    <Label className="text-xs">{t('official_email', 'Official Email')}</Label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input type="email" value={eclForm.email} onChange={(e) => setEclForm({ ...eclForm, email: e.target.value })} placeholder="unit@coalrr.gov.in" className="pl-9" />
                    </div>
                  </div>
                  <Captcha purpose="ecl-forget-password" onVerified={() => setEclCaptchaVerified(true)} />
                  <Button onClick={submitForgetPassword} disabled={loading || !eclForm.email || !eclCaptchaVerified} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} {t('send_reset_link_btn', 'Send Reset Link')}
                  </Button>
                  <Button variant="ghost" onClick={() => setAuthStep('credentials')} className="w-full text-xs">
                    {t('back_to_login', 'Back to Login')}
                  </Button>
                </div>
              </motion.div>
            )}

            {authStep === 'ecl-register' && (
              <motion.div
                key="ecl-register"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <EclRegistrationView isEmbedded onBackToLogin={() => setAuthStep('credentials')} />
              </motion.div>
            )}

            {authStep === 'otp' && (
              <motion.div
                key="otp"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.25 }}
                className="space-y-5"
              >
                <div className="text-center space-y-2">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-foreground">{t('verification_required_title', 'Verification Required')}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{t('otp_verification_desc', 'Please enter the 6-digit OTP sent to your contact.')}</p>
                  </div>
                  {expiresIn > 0 ? (
                    <span className="inline-flex items-center text-xs text-primary bg-primary/10 px-2.5 py-0.5 rounded-full font-mono font-medium">
                      {t('code_expires_in', { time: `${Math.floor(expiresIn / 60)}:${(expiresIn % 60).toString().padStart(2, '0')}` }, `Code expires in ${Math.floor(expiresIn / 60)}:${(expiresIn % 60).toString().padStart(2, '0')}`)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-xs text-destructive bg-destructive/10 px-2.5 py-0.5 rounded-full font-mono font-medium">
                      {t('code_expired', 'Code expired. Please request a new one.')}
                    </span>
                  )}
                </div>

                <div className="flex justify-center py-1">
                  <InputOTP maxLength={6} value={otpValue} onChange={setOtpValue} autoFocus>
                    <InputOTPGroup>
                      <InputOTPSlot index={0} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={1} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={2} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={3} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={4} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                      <InputOTPSlot index={5} className="w-10 h-12 text-lg font-bold bg-muted/30 border-border focus:border-primary" />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <Button
                    onClick={submitOTP}
                    disabled={loading || otpValue.length !== 6 || expiresIn === 0}
                    className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md transition-all"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                    {t('verify_sign_in_btn', 'Verify & Sign In')}
                  </Button>
                  {showResendCaptcha && (
                    <Captcha
                      key={resendCaptchaNonce}
                      purpose="resend-otp"
                      consumeOnVerify={false}
                      onVerified={(captchaId, solution) => {
                        setResendCaptchaProof({ id: captchaId, solution })
                      }}
                    />
                  )}
                  <Button
                    variant="ghost"
                    onClick={handleResendOTP}
                    disabled={resending || resendCooldown > 0 || expiresIn === 0 || (showResendCaptcha && !resendCaptchaProof)}
                    className="w-full text-xs text-muted-foreground hover:text-foreground h-9"
                  >
                    {resending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                    {resendCooldown > 0 ? t('resend_cooldown', { seconds: resendCooldown }, `Resend available in ${resendCooldown}s`) : t('resend_otp', 'Resend OTP')}
                  </Button>
                  <Button
                    variant="link"
                    onClick={() => {
                      setAuthStep('credentials')
                      setOtpValue('')
                      setShowResendCaptcha(false)
                      setResendCaptchaProof(null)
                    }}
                    className="w-full text-xs text-muted-foreground hover:text-foreground"
                  >
                    {t('back_to_login_link', 'Back to login')}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">{t('portal_spec_footnote', 'Two portals per spec §1: ECL Internal (Unit/Area/HQ officers) & Public Citizen (landowners/nominees).')}</p>
      </div>
    </div>
  )
}

