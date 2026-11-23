'use client'

import * as React from 'react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { RefreshCw, CheckCircle, AlertCircle, Loader2, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

/**
 * Safely evaluates standard arithmetic expressions without `eval` or `new Function`.
 * Handles +, -, *, /, (), Unicode minus, and multi-step operations.
 */
export function solveCaptchaChallenge(rawChallenge: string): string | null {
  if (!rawChallenge || typeof rawChallenge !== 'string') return null

  let textToSolve = rawChallenge.trim()

  // Handle base64 SVG challenge if present
  if (textToSolve.startsWith('data:image/svg+xml;base64,')) {
    try {
      const base64Data = textToSolve.slice(textToSolve.indexOf(',') + 1)
      const decodedSvg = typeof window !== 'undefined'
        ? window.atob(base64Data)
        : Buffer.from(base64Data, 'base64').toString('utf-8')
      const textMatches = decodedSvg.match(/<text[^>]*>([\s\S]*?)<\/text>/gi)
      if (textMatches && textMatches.length > 0) {
        textToSolve = textMatches.map(m => m.replace(/<[^>]+>/g, '').trim()).join('')
      }
    } catch {
      // Fallback to textToSolve as is
    }
  }

  // Normalize common math symbols
  const normalized = textToSolve
    .replace(/[\u2212\u2013\u2014]/g, '-') // Unicode minus & dashes
    .replace(/[\u00D7xX]/g, '*')           // Multiplication signs
    .replace(/[\u00F7]/g, '/')             // Division signs
    .replace(/=/g, '')                     // Remove '=' if present
    .trim()

  // If arithmetic with at least one operator and digits
  if (/[+\-*/]/.test(normalized) && /\d/.test(normalized) && /^[\d\s+\-*/()]+$/.test(normalized)) {
    const rawTokens = normalized.match(/\d+|[+\-*/()]/g)
    if (!rawTokens || rawTokens.length === 0) return null
    const tokens: string[] = rawTokens

    let idx = 0

    function parsePrimary(): number {
      if (idx >= tokens.length) throw new Error('Unexpected end of expression')
      const token = tokens[idx++]
      if (token === '(') {
        const val = parseAddSub()
        if (idx >= tokens.length || tokens[idx++] !== ')') throw new Error('Unbalanced parentheses')
        return val
      }
      if (token === '-') return -parsePrimary()
      if (token === '+') return parsePrimary()
      const num = Number(token)
      if (isNaN(num)) throw new Error('Invalid number: ' + token)
      return num
    }

    function parseMulDiv(): number {
      let val = parsePrimary()
      while (idx < tokens.length && (tokens[idx] === '*' || tokens[idx] === '/')) {
        const op = tokens[idx++]
        const right = parsePrimary()
        if (op === '*') {
          val = val * right
        } else {
          if (right === 0) throw new Error('Division by zero')
          val = Math.floor(val / right)
        }
      }
      return val
    }

    function parseAddSub(): number {
      let val = parseMulDiv()
      while (idx < tokens.length && (tokens[idx] === '+' || tokens[idx] === '-')) {
        const op = tokens[idx++]
        const right = parseMulDiv()
        if (op === '+') {
          val = val + right
        } else {
          val = val - right
        }
      }
      return val
    }

    try {
      const result = parseAddSub()
      if (idx === tokens.length && !isNaN(result) && isFinite(result)) {
        return String(result)
      }
    } catch {
      return null
    }
  }

  // If alphanumeric extracted from SVG
  const cleanAlpha = textToSolve.replace(/[^a-zA-Z0-9]/g, '')
  if (cleanAlpha.length >= 3 && cleanAlpha.length <= 10) {
    return cleanAlpha
  }

  return null
}

interface CaptchaProps {
  purpose: string
  onVerified?: (captchaId: string, solution: string) => void
  className?: string
  autoFillEnabled?: boolean
  consumeOnVerify?: boolean
}

type CaptchaState = 'loading' | 'idle' | 'validating' | 'success' | 'error'

export function Captcha({
  purpose,
  onVerified,
  className,
  autoFillEnabled = true,
  consumeOnVerify,
}: CaptchaProps) {
  const t = useAppTranslation('common')
  const [captchaId, setCaptchaId] = React.useState<string | null>(null)
  const [challenge, setChallenge] = React.useState<string>('')
  const [answer, setAnswer] = React.useState<string>('')
  const [state, setState] = React.useState<CaptchaState>('loading')
  const [errorMsg, setErrorMsg] = React.useState<string>('')

  const fetchChallenge = React.useCallback(async (isRefresh = false) => {
    setState('loading')
    setErrorMsg('')
    setAnswer('')
    try {
      const url = isRefresh && captchaId ? '/api/captcha/refresh' : '/api/captcha/generate'
      const payload = isRefresh && captchaId ? { oldId: captchaId, purpose } : { purpose }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!res.ok) throw new Error('Failed to load CAPTCHA')
      
      const data = await res.json()
      setCaptchaId(data.id)
      setChallenge(data.challenge)
      setState('idle')
    } catch (err: any) {
      setState('error')
      setErrorMsg(err.message || 'Connection error')
    }
  }, [purpose, captchaId])

  const lastValidatedAnswer = React.useRef<string>('')
  const isValidatingRef = React.useRef<boolean>(false)
  const isVerifiedRef = React.useRef<boolean>(false)
  const debounceTimerRef = React.useRef<NodeJS.Timeout | null>(null)

  React.useEffect(() => {
    fetchChallenge()
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // Empty dep array to run once on mount

  const handleValidate = React.useCallback(async (explicitAnswer?: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }

    if (isVerifiedRef.current || isValidatingRef.current) return

    const val = (typeof explicitAnswer === 'string' ? explicitAnswer : answer).trim()
    if (!val || !captchaId) return
    
    // Prevent repeated validation of the exact same wrong answer
    if (val === lastValidatedAnswer.current && state === 'error') return

    isValidatingRef.current = true
    setState('validating')
    setErrorMsg('')
    lastValidatedAnswer.current = val

    try {
      const shouldConsume = consumeOnVerify ?? (purpose === 'ecl-registration' ? false : true)
      const res = await fetch('/api/captcha/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: captchaId, answer: val, consume: shouldConsume })
      })
      const data = await res.json()

      if (data.valid) {
        isVerifiedRef.current = true
        setState('success')
        onVerified?.(captchaId, val)
      } else {
        isVerifiedRef.current = false
        setState('error')
        setErrorMsg(data.reason || 'Incorrect answer')
        
        // If too many attempts or expired, we need a new challenge
        if (data.reason?.toLowerCase().includes('expired') || data.reason?.toLowerCase().includes('too many')) {
          setCaptchaId(null) // force new generation
          setTimeout(() => fetchChallenge(), 2000) // fetch new after showing error briefly
        }
      }
    } catch (err) {
      isVerifiedRef.current = false
      setState('error')
      setErrorMsg('Validation failed to reach server')
    } finally {
      isValidatingRef.current = false
    }
  }, [answer, captchaId, fetchChallenge, onVerified, state])

  // Automated calculation and fill handler
  const handleAutoFill = React.useCallback(async () => {
    if (!challenge || state === 'loading' || isValidatingRef.current || isVerifiedRef.current) return
    const calculated = solveCaptchaChallenge(challenge)
    if (calculated !== null) {
      setAnswer(calculated)
      await handleValidate(calculated)
    } else {
      setErrorMsg(t('captcha.unsolvable', 'Could not auto-calculate CAPTCHA'))
    }
  }, [challenge, state, handleValidate, t])

  const handleAnswerChange = React.useCallback((rawVal: string) => {
    setAnswer(rawVal)
    if (isVerifiedRef.current) return

    // Clear stale errors immediately when user types
    if (errorMsg) setErrorMsg('')
    if (state === 'error') setState('idle')

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }

    const trimmed = rawVal.trim()
    if (!trimmed || !captchaId) return

    // If arithmetic/solvable challenge, don't prematurely validate incomplete input
    const expected = solveCaptchaChallenge(challenge)
    if (expected && trimmed.length < expected.length) {
      return
    }

    debounceTimerRef.current = setTimeout(() => {
      handleValidate(trimmed)
    }, 1000)
  }, [captchaId, challenge, errorMsg, handleValidate, state])

  if (state === 'success') {
    return (
      <div className={cn("flex items-center gap-2 text-success bg-success-soft dark:bg-success-soft dark:text-success p-2.5 rounded-md border border-success dark:border-success/50", className)}>
        <CheckCircle className="w-4 h-4 shrink-0" />
        <span className="font-medium text-[13px]">{t('captcha.passed', 'Security Check Passed')}</span>
      </div>
    )
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between">
        <Label className="text-xs font-medium text-foreground">
          {t('captcha.security_check', 'Security Check')}{' '}
          <span className="text-muted-foreground font-normal ml-1">
            {t('captcha.solve_to_continue', 'Solve to continue')}
          </span>
        </Label>
        <div className="flex items-center gap-1.5">
          {autoFillEnabled && (
            <Button 
              type="button"
              variant="outline" 
              size="sm" 
              onClick={handleAutoFill}
              disabled={state === 'loading' || state === 'validating' || !challenge}
              title={t('captcha.auto_fill_title', 'Auto calculate and fill CAPTCHA')}
              className="h-6 px-2 text-[11px] font-medium gap-1 text-primary hover:text-primary hover:bg-primary/10 border-primary/30 shadow-none transition-colors"
            >
              <Sparkles className="w-3 h-3 text-amber-500 animate-pulse" />
              <span>{t('captcha.auto_fill', 'Auto Fill')}</span>
            </Button>
          )}
          <Button 
            type="button"
            variant="ghost" 
            size="icon" 
            onClick={() => fetchChallenge(true)}
            disabled={state === 'loading' || state === 'validating'}
            title={t('captcha.new_challenge', 'Get a new challenge')}
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", state === 'loading' && "animate-spin")} />
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div 
          className="relative flex-1 rounded-md py-1.5 px-3 border border-warning bg-warning-soft dark:border-warning/50 dark:bg-warning-soft/30 text-center font-mono text-base font-bold tracking-[0.15em] select-none text-warning-foreground dark:text-warning shadow-inner overflow-hidden"
        >
          {/* Subtle noise/dot texture overlay */}
          <div 
            className="absolute inset-0 opacity-[0.08] dark:opacity-[0.04] pointer-events-none mix-blend-multiply dark:mix-blend-overlay" 
            style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'12\' height=\'12\' viewBox=\'0 0 12 12\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cpath d=\'M5 5h2v2H5V5zm4 4h2v2H9V9zM1 1h2v2H1V1zm8 0h2v2H9V1zM1 9h2v2H1V9z\' fill=\'%23000000\' fill-opacity=\'1\' fill-rule=\'evenodd\'/%3E%3C/svg%3E")' }}
          />
          <div className="relative z-10 flex items-center justify-center filter drop-shadow-sm">
            {state === 'loading' && !challenge ? (
               <span className="flex items-center justify-center opacity-60"><Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /></span>
            ) : challenge}
          </div>
        </div>
        {/* Only show equals sign for math challenges */}
        {(challenge.includes('+') || challenge.includes('-') || challenge.includes('−') || challenge.includes('×') || challenge.includes('÷')) && (
          <span className="text-muted-foreground font-mono text-sm font-medium opacity-70">=</span>
        )}
        <div className="relative w-20 shrink-0">
          <Input 
            type="text"
            placeholder="?"
            className="w-full text-center font-mono text-sm h-8 pr-6 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            value={answer}
            onChange={(e) => handleAnswerChange(e.target.value)}
            onBlur={() => {
              if (!isVerifiedRef.current && answer.trim()) {
                handleValidate()
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (!isVerifiedRef.current && answer.trim()) {
                  handleValidate()
                }
              }
            }}
            disabled={state === 'loading' || state === 'validating'}
            autoComplete="off"
          />
          {state === 'validating' && (
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>

      {state === 'error' && errorMsg && (
        <div className="flex items-center gap-1.5 text-[12px] text-destructive mt-0.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="font-medium">{errorMsg}</span>
        </div>
      )}
    </div>
  )
}

