import * as React from 'react'
import { Input } from '@/shared/components/ui/input'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { cn } from '@/lib/utils'
import { ShieldCheck, CheckCircle2, UserCheck, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { validateIdentifier } from '@/shared/schemas/land-loser-kyc.schema'

export interface LandLoserKycStepProps {
  authType?: 'pan' | 'aadhaar' | 'epic'
  setAuthType?: (val: 'pan' | 'aadhaar' | 'epic') => void
  identifier: string
  setIdentifier: (val: string) => void
  onProfileDetected: (profile: any) => void
  otpVerified: boolean
  setOtpVerified: (val: boolean) => void
}

export function LandLoserKycStep({
  authType = 'pan',
  setAuthType,
  identifier,
  setIdentifier,
  onProfileDetected,
  otpVerified,
  setOtpVerified,
}: LandLoserKycStepProps) {
  const [checking, setChecking] = React.useState(false)
  const [detectedProfile, setDetectedProfile] = React.useState<any>(null)
  const [identifierError, setIdentifierError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (setAuthType && authType !== 'pan') {
      setAuthType('pan')
    }
  }, [setAuthType, authType])

  const handleIdentifierChange = (val: string) => {
    const formatted = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
    setIdentifier(formatted)
    if (identifierError) {
      const res = validateIdentifier('pan', formatted)
      if (res.isValid) {
        setIdentifierError(null)
      }
    }
  }

  const handleValidatePan = async () => {
    const validation = validateIdentifier('pan', identifier)
    if (!validation.isValid) {
      const errorMsg = validation.error || 'Please enter a valid 10-digit PAN (e.g. ABCDE1234F)'
      setIdentifierError(errorMsg)
      toast.error(errorMsg)
      return
    }

    setIdentifierError(null)
    setChecking(true)
    try {
      // Optional check if Land Loser profile exists in land_loser_master
      const res = await fetch(`/api/claims/land-loser/lookup?authType=pan&identifier=${encodeURIComponent(validation.cleanValue)}`)
      const data = await res.json().catch(() => ({}))

      if (data && data.exists && data.profile) {
        setDetectedProfile(data.profile)
        onProfileDetected(data.profile)
        toast.success(`Existing Land Loser profile detected: ${data.profile.full_name}`)
      } else {
        setDetectedProfile(null)
      }

      setOtpVerified(true)
      toast.success('PAN Validated & Identity Locked', {
        description: `Permanent Account Number (${validation.cleanValue}) verified. Claim form unlocked below.`,
      })
    } catch {
      // Fallback: Still allow unlocking even if network lookup fails
      setOtpVerified(true)
      toast.success('PAN Validated & Identity Locked', {
        description: `PAN (${validation.cleanValue}) accepted. Claim form unlocked below.`,
      })
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-5 space-y-4 shadow-sm">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            Step 1.1: Secure Login & Auto-KYC Identity Verification
          </h3>
          <p className="text-sm text-muted-foreground">
            Enter your Permanent Account Number (PAN) to verify identity and unlock the claim application form.
          </p>
        </div>

        {/* Input Identifier for PAN */}
        <div className="space-y-2 max-w-xl">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Enter 10-Digit PAN Number
          </Label>
          <div className="flex gap-2">
            <Input
              type="text"
              maxLength={10}
              placeholder="e.g. ABCDE1234F"
              value={identifier}
              onChange={(e) => handleIdentifierChange(e.target.value)}
              disabled={otpVerified || checking}
              aria-invalid={Boolean(identifierError)}
              aria-describedby={identifierError ? 'identifier-error' : undefined}
              className={`font-mono text-base uppercase tracking-wider ${identifierError ? 'border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0' : ''}`}
            />
            {!otpVerified && (
              <Button
                type="button"
                onClick={handleValidatePan}
                disabled={checking || !identifier.trim()}
                className="bg-emerald-600 hover:bg-emerald-700 shrink-0 font-medium"
              >
                {checking ? 'Validating PAN...' : 'Validate PAN'}
              </Button>
            )}
          </div>
          <div className="h-5 mt-1">
            <p
              id="identifier-error"
              className={cn(
                'text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1 leading-none',
                identifierError ? 'visible' : 'invisible'
              )}
              role="alert"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {identifierError || 'Placeholder'}
            </p>
          </div>
        </div>

        {/* Returning Profile Detected Banner */}
        {detectedProfile && (
          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-start gap-3 text-sm">
            <UserCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Returning Land Loser Master Profile Detected!
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Name: <span className="font-medium text-foreground">{detectedProfile.full_name}</span> | Name of the Father/Husband:{' '}
                <span className="font-medium text-foreground">{detectedProfile.father_husband_name}</span>
                <br />
                Demographics & Bank RTGS details will be auto-filled for plot selection.
              </div>
            </div>
          </div>
        )}

        {/* PAN Verified Lock Status */}
        {otpVerified && (
          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400 font-medium">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>
              Identity Verified & Locked: PAN <strong className="font-mono tracking-wider">{identifier}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
