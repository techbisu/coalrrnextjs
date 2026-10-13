'use client'

'use client'

import React, { useState, Suspense } from 'react'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { Lock, Loader2, ArrowRight, CheckCircle2 } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

function ResetPasswordForm() {
  const t = useAppTranslation('auth')
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirmPassword) {
      toast.error(t('reset.passwords_mismatch'))
      return
    }
    if (password.length < 8) {
      toast.error(t('reset.password_too_short'))
      return
    }

    setLoading(true)
    try {
      const r = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password })
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || t('reset.reset_failed'))
      
      setSuccess(true)
      toast.success(data.message)
      setTimeout(() => {
        router.push('/')
      }, 3000)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('reset.reset_failed'))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div className="text-center py-4">
        <p className="text-destructive font-medium text-sm">{t('reset.invalid_token')}</p>
        <Button variant="link" onClick={() => router.push('/')} className="mt-2 text-xs">{t('reset.return_to_login')}</Button>
      </div>
    )
  }

  if (success) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center space-y-3 py-4">
        <CheckCircle2 className="w-12 h-12 text-success mx-auto" />
        <h3 className="text-lg font-medium text-foreground">{t('reset.password_reset_success')}</h3>
        <p className="text-sm text-muted-foreground">{t('reset.password_reset_success_desc')}</p>
        <p className="text-xs text-muted-foreground animate-pulse">{t('reset.redirecting')}</p>
      </motion.div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="text-center space-y-1 mb-6">
        <h3 className="text-lg font-medium text-foreground">{t('reset.create_new_password')}</h3>
        <p className="text-xs text-muted-foreground">{t('reset.enter_new_password')}</p>
      </div>
      
      <div>
        <Label className="text-xs">{t('reset.new_password')}</Label>
        <div className="relative mt-1">
          <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input 
            type="password" 
            value={password} 
            onChange={(e) => setPassword(e.target.value)} 
            placeholder="••••••••" 
            className="pl-9" 
            minLength={8}
            required 
          />
        </div>
      </div>
      
      <div>
        <Label className="text-xs">{t('reset.confirm_password')}</Label>
        <div className="relative mt-1">
          <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input 
            type="password" 
            value={confirmPassword} 
            onChange={(e) => setConfirmPassword(e.target.value)} 
            placeholder="••••••••" 
            className="pl-9" 
            minLength={8}
            required 
          />
        </div>
      </div>

      <Button type="submit" disabled={loading || !password || !confirmPassword} className="w-full bg-brand hover:bg-brand/90 mt-6">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} {t('reset.update_password')}
      </Button>
    </form>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-brand-soft/30 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl overflow-hidden shrink-0">
            <Image src="/logo.svg" alt="COALRR Logo" width={56} height={56} priority unoptimized className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">COALRR</h1>
          <p className="text-sm text-muted-foreground">Account Recovery</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-6 shadow-lg overflow-hidden">
          <Suspense fallback={<div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
