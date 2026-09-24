'use client'

import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useUiState } from '@/providers/UiStateProvider'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import { Mountain, ShieldCheck, Users, Mail, Phone, Lock, Fingerprint, Loader2, CheckCircle2, ArrowRight, Building2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Captcha } from '@/modules/captcha/components/Captcha'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/shared/components/ui/input-otp'
import { motion, AnimatePresence } from 'framer-motion'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

type Portal = 'ecl' | 'public'
type Mode = 'login' | 'register'

export function AuthView() {
  const t = useAppTranslation('auth')
  const [portal, setPortal] = React.useState<Portal>('ecl')
  const [mode, setMode] = React.useState<Mode>('login')
  const [loading, setLoading] = React.useState(false)
  const { setView } = useUiState()
  const [eclForm, setEclForm] = React.useState({ email: '', password: '' })
  const [regForm, setRegForm] = React.useState({ aadhaarNumber: '', name: '', mobile: '', plot_id: '', otp: '' })
  const [otpRequested, setOtpRequested] = React.useState(false)
  const [pubForm, setPubForm] = React.useState({ mobile: '', otp: '' })
  const [pubOtpRequested, setPubOtpRequested] = React.useState(false)
  const [eclCaptchaVerified, setEclCaptchaVerified] = React.useState(false)
  const [regCaptchaVerified, setRegCaptchaVerified] = React.useState(false)
  const [pubCaptchaVerified, setPubCaptchaVerified] = React.useState(false)

  // OTP & Reset Flow State
  const [authStep, setAuthStep] = React.useState<'credentials' | 'otp' | 'forget-password'>('credentials')
  const [sessionId, setSessionId] = React.useState<string | null>(null)
  const [otpValue, setOtpValue] = React.useState('')
  const [resending, setResending] = React.useState(false)
  const [expiresIn, setExpiresIn] = React.useState(600)
  const [resendCooldown, setResendCooldown] = React.useState(30)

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
    setLoading(true)
    try {
      if (portal === 'ecl') {
        const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ portal: 'ecl', email: eclForm.email, password: eclForm.password }) })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)

        if (data.requireOtp) {
          setSessionId(data.sessionId)
          setExpiresIn(600)
          setResendCooldown(30)
          setAuthStep('otp')
          toast.success(data.message, data.devOtp ? { description: `[DEV ONLY] OTP is: ${data.devOtp}`, duration: 10000 } : undefined)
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
        const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ portal: 'public', mobile: pubForm.mobile }) })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)

        setSessionId(data.sessionId)
        setExpiresIn(600)
        setResendCooldown(30)
        setAuthStep('otp')
        toast.success(data.message, data.devOtp ? { description: `[DEV ONLY] OTP is: ${data.devOtp}`, duration: 10000 } : undefined)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('login.auth_failed'))
    } finally { setLoading(false) }
  }

  const submitOTP = async () => {
    if (!sessionId) return
    setLoading(true)
    try {
      const r = await fetch('/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, otp: otpValue }) })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error)

      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      toast.success(data.message)
      setView(portal === 'ecl' ? 'dashboard' : 'form-i-wizard')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('login.otp_verify_failed'))
    } finally { setLoading(false) }
  }

  const handleResendOTP = async () => {
    if (!sessionId || resendCooldown > 0) return
    setResending(true)
    try {
      const r = await fetch('/api/auth/resend-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId }) })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error)
      toast.success(data.message, data.devOtp ? { description: `[DEV ONLY] Resent OTP is: ${data.devOtp}`, duration: 10000 } : undefined)
      setResendCooldown(30)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('login.resend_otp_failed'))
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
      toast.error(e instanceof Error ? e.message : t('login.reset_request_failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-brand-soft/30 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl overflow-hidden shrink-0">
            <img src="/logo.svg" alt="COALRR Logo" className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">COALRR</h1>
          <p className="text-sm text-muted-foreground">{t('login.tagline')}</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-6 shadow-lg overflow-hidden">
          <AnimatePresence mode="wait">
            {authStep === 'credentials' && (
              <motion.div
                key="credentials"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-5 grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-1">
                  <button onClick={() => setPortal('ecl')} className={cn('flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition', portal === 'ecl' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                    <Building2 className="h-4 w-4" /> {t('login.ecl_portal')}
                  </button>
                  <button onClick={() => setPortal('public')} className={cn('flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition', portal === 'public' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                    <Users className="h-4 w-4" /> {t('login.public_citizen')}
                  </button>
                </div>
                {portal === 'public' && (
                  <div className="mb-4 flex items-center gap-2 text-xs">
                    <button onClick={() => setMode('login')} className={cn('flex-1 rounded-md py-1.5 font-medium transition', mode === 'login' ? 'bg-warning-soft text-warning-soft-foreground' : 'text-muted-foreground')}>{t('login.login')}</button>
                    <button onClick={() => setMode('register')} className={cn('flex-1 rounded-md py-1.5 font-medium transition', mode === 'register' ? 'bg-warning-soft text-warning-soft-foreground' : 'text-muted-foreground')}>{t('login.register')}</button>
                  </div>
                )}
                {portal === 'ecl' && (
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">{t('login.official_email')}</Label>
                      <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input type="email" value={eclForm.email} onChange={(e) => setEclForm({ ...eclForm, email: e.target.value })} placeholder="unit@coalrr.gov.in" className="pl-9" />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">{t('login.password')}</Label>
                        <button type="button" onClick={() => setAuthStep('forget-password')} className="text-xs text-brand-foreground-strong hover:underline">{t('login.forgot_password')}</button>
                      </div>
                      <div className="relative mt-1">
                        <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input type="password" value={eclForm.password} onChange={(e) => setEclForm({ ...eclForm, password: e.target.value })} placeholder="••••••••" className="pl-9" onKeyDown={(e) => e.key === 'Enter' && submitCredentials()} />
                      </div>
                    </div>
                    <Alert className="border-info bg-info-soft">
                      <ShieldCheck className="h-4 w-4 text-info" />
                      <AlertDescription className="text-xs text-info"><strong>{t('login.demo_credentials')}:</strong> {t('login.demo_password_for', { code: 'demo1234' })}</AlertDescription>
                    </Alert>
                    <Captcha purpose="ecl-login" onVerified={() => setEclCaptchaVerified(true)} />
                    <Button onClick={submitCredentials} disabled={loading || !eclForm.email || !eclForm.password || !eclCaptchaVerified} className="w-full bg-brand hover:bg-brand/90">
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {t('login.sign_in_ecl')}
                    </Button>
                    <div className="rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      <p className="mb-1 font-medium">{t('login.demo_accounts')}:</p>
                      <ul className="space-y-0.5 font-mono">
                        <li>{t('login.super_admin_demo')}</li>
                      </ul>
                    </div>
                  </div>
                )}
                {portal === 'public' && mode === 'register' && (
                  <div className="space-y-3">
                    <Alert className="border-warning bg-warning-soft">
                      <Fingerprint className="h-4 w-4 text-warning" />
                      <AlertDescription className="text-xs text-warning">{t('login.aadhaar_register_desc')}</AlertDescription>
                    </Alert>
                    <div><Label className="text-xs">{t('login.full_name')}</Label><Input value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder={t('login.full_name_ph')} /></div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><Label className="text-xs">{t('login.aadhaar_number')}</Label><Input value={regForm.aadhaarNumber} onChange={(e) => setRegForm({ ...regForm, aadhaarNumber: e.target.value.replace(/[^0-9-]/g, '').slice(0, 14) })} placeholder="1234-5678-9012" maxLength={14} /></div>
                      <div><Label className="text-xs">{t('login.mobile')}</Label><Input value={regForm.mobile} onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="9876543210" maxLength={10} /></div>
                    </div>
                    <div><Label className="text-xs">{t('login.otp_verification')}</Label>
                      <div className="mt-1 flex gap-2">
                        <Input value={regForm.otp} onChange={(e) => setRegForm({ ...regForm, otp: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder={t('login.otp_placeholder')} className="font-mono" maxLength={6} />
                        <Button type="button" variant="outline" onClick={() => { setOtpRequested(true); toast.success(t('login.otp_sent'), { description: t('login.otp_sent_desc') }) }} disabled={otpRequested || regForm.mobile.length !== 10} className="shrink-0">{t('login.send_otp')}</Button>
                      </div>
                    </div>
                    <Captcha purpose="public-register" onVerified={() => setRegCaptchaVerified(true)} />
                    <Button onClick={submitCredentials} disabled={loading || !regForm.name || !regForm.aadhaarNumber || regForm.mobile.length !== 10 || regForm.otp.length !== 6 || !regCaptchaVerified} className="w-full bg-brand hover:bg-brand/90">
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} {t('login.register_continue')}
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">{t('login.already_registered')} <button onClick={() => setMode('login')} className="font-medium text-brand-foreground-strong hover:underline">{t('login.login_instead')}</button></p>
                  </div>
                )}
                {portal === 'public' && mode === 'login' && (
                  <div className="space-y-3">
                    <div><Label className="text-xs">{t('login.registered_mobile')}</Label>
                      <div className="relative mt-1">
                        <Phone className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input value={pubForm.mobile} onChange={(e) => setPubForm({ ...pubForm, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="9876543210" className="pl-9" maxLength={10} />
                      </div>
                    </div>
                    <Captcha purpose="public-login" onVerified={() => setPubCaptchaVerified(true)} />
                    <Button onClick={submitCredentials} disabled={loading || pubForm.mobile.length !== 10 || !pubCaptchaVerified} className="w-full bg-brand hover:bg-brand/90">
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} {t('login.continue_to_otp')}
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">{t('login.new_user')} <button onClick={() => setMode('register')} className="font-medium text-brand-foreground-strong hover:underline">{t('login.register_here')}</button></p>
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
                  <h3 className="text-lg font-medium text-foreground">{t('reset.reset_password')}</h3>
                  <p className="text-xs text-muted-foreground">{t('login.forgot_desc')}</p>
                </div>
                <div className="space-y-3 mt-4">
                  <div>
                    <Label className="text-xs">{t('login.official_email')}</Label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input type="email" value={eclForm.email} onChange={(e) => setEclForm({ ...eclForm, email: e.target.value })} placeholder="unit@coalrr.gov.in" className="pl-9" />
                    </div>
                  </div>
                  <Captcha purpose="ecl-forget-password" onVerified={() => setEclCaptchaVerified(true)} />
                  <Button onClick={submitForgetPassword} disabled={loading || !eclForm.email || !eclCaptchaVerified} className="w-full bg-brand hover:bg-brand/90">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} {t('login.send_reset_link')}
                  </Button>
                  <Button variant="ghost" onClick={() => setAuthStep('credentials')} className="w-full text-xs">
                    {t('login.back_to_login')}
                  </Button>
                </div>
              </motion.div>
            )}

            {authStep === 'otp' && (
              <motion.div
                key="otp"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                <div className="text-center space-y-1">
                  <h3 className="text-lg font-medium text-foreground">{t('login.verification_required')}</h3>
                  <p className="text-xs text-muted-foreground">{t('login.otp_enter_desc')}</p>
                  {expiresIn > 0 ? (
                    <p className="text-xs text-warning font-medium">{t('login.code_expires_in', { time: `${Math.floor(expiresIn / 60)}:${(expiresIn % 60).toString().padStart(2, '0')}` })}</p>
                  ) : (
                    <p className="text-xs text-destructive font-medium">{t('login.code_expired')}</p>
                  )}
                </div>
                <div className="flex justify-center py-2">
                  <InputOTP maxLength={6} value={otpValue} onChange={setOtpValue} autoFocus>
                    <InputOTPGroup>
                      <InputOTPSlot index={0} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                      <InputOTPSlot index={1} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                      <InputOTPSlot index={2} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                      <InputOTPSlot index={3} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                      <InputOTPSlot index={4} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                      <InputOTPSlot index={5} className="w-10 h-12 text-lg font-medium bg-muted/20 border-border" />
                    </InputOTPGroup>
                  </InputOTP>
                </div>
                <div className="flex flex-col gap-2">
                  <Button onClick={submitOTP} disabled={loading || otpValue.length !== 6 || expiresIn === 0} className="w-full bg-foreground hover:bg-muted text-white shadow-sm transition-all">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {t('login.verify_sign_in')}
                  </Button>
                  <Button variant="ghost" onClick={handleResendOTP} disabled={resending || resendCooldown > 0 || expiresIn === 0} className="w-full text-xs text-muted-foreground hover:text-foreground">
                    {resending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                    {resendCooldown > 0 ? t('login.resend_available_in', { sec: resendCooldown }) : t('login.resend_otp')}
                  </Button>
                  <Button variant="link" onClick={() => { setAuthStep('credentials'); setOtpValue('') }} className="w-full text-xs text-muted-foreground">
                    {t('login.back_to_login')}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">{t('login.footer_two_portals')} <strong>{t('login.ecl_internal')}</strong> ({t('login.ecl_internal_desc')}) &amp; <strong>{t('login.public_citizen')}</strong> ({t('login.public_citizen_desc')}).</p>
      </div>
    </div>
  )
}

