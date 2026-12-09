import * as React from 'react'
import { Input } from '@/shared/components/ui/input'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import { ShieldCheck, CheckCircle2, UserCheck, AlertCircle, Eye, EyeOff } from 'lucide-react'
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
  citizenProfile?: any
  claimantName?: string
  fatherHusbandName?: string
  dob?: string
  mobile?: string
  aadhaarLast4?: string
  permanentAddress?: string
  hmacVerified?: boolean
}

export function LandLoserKycStep({
  authType = 'pan',
  setAuthType,
  identifier,
  setIdentifier,
  onProfileDetected,
  otpVerified,
  setOtpVerified,
  citizenProfile,
  claimantName,
  fatherHusbandName,
  dob,
  mobile,
  aadhaarLast4,
  permanentAddress,
  hmacVerified = false,
}: LandLoserKycStepProps) {
  const [checking, setChecking] = React.useState(false)
  const [detectedProfile, setDetectedProfile] = React.useState<any>(null)
  const [identifierError, setIdentifierError] = React.useState<string | null>(null)
  const [showPan, setShowPan] = React.useState(false)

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
      const res = await fetch(`/api/claims/land-loser/lookup?authType=pan&identifier=${encodeURIComponent(validation.cleanValue)}`)

      // C12 FIX: Only proceed with verification if the HTTP response is OK.
      // setOtpVerified(true) must NEVER be called on a failed/error response.
      if (!res.ok) {
        setOtpVerified(false)
        const errData = await res.json().catch(() => ({}))
        const errMsg = errData?.message || `PAN validation failed (HTTP ${res.status}). Please try again.`
        toast.error(errMsg)
        return
      }

      const data = await res.json().catch(() => ({}))

      // Additionally confirm the response body signals verification success
      if (data && data.exists && data.profile) {
        setDetectedProfile(data.profile)
        onProfileDetected(data.profile)
        toast.success(`Existing Land Loser profile detected: ${data.profile.full_name}`)
        // Only unlock the form once the lookup has verifiably succeeded
        setOtpVerified(true)
        toast.success('PAN Validated & Identity Locked', {
          description: `Permanent Account Number (${validation.cleanValue}) verified. Claim form unlocked below.`,
        })
      } else {
        setDetectedProfile(null)
        onProfileDetected({ panNumber: validation.cleanValue })
        // No verifiable profile → do NOT unlock the form
        setOtpVerified(false)
        toast.warning('No verified Land Loser profile found for this PAN. Identity not unlocked.')
      }
    } catch {
      // C12 FIX: Network/parse errors must NOT silently verify the citizen.
      setOtpVerified(false)
      toast.error('PAN validation failed due to a network error. Please check your connection and try again.')
    } finally {
      setChecking(false)
    }
  }

  const isPanLocked = Boolean(otpVerified && identifier && (citizenProfile?.pan_number || detectedProfile || claimantName))
  const maskedPan = identifier
    ? `${identifier.slice(0, 5)}XXXX${identifier.slice(-1)}`
    : ''

  const effectiveName = claimantName || detectedProfile?.full_name || citizenProfile?.name || citizenProfile?.full_name
  const effectiveFather = fatherHusbandName || detectedProfile?.father_husband_name || citizenProfile?.father_husband_name
  const effectiveDob = dob || citizenProfile?.date_of_birth
  const effectiveMobile = mobile || citizenProfile?.mobile
  const effectiveAadhaar = aadhaarLast4 || (citizenProfile?.aadhaar_last4 ? `•••• •••• ${citizenProfile.aadhaar_last4}` : null)
  const effectiveAddress = permanentAddress || detectedProfile?.permanent_address || citizenProfile?.address

  return (
    <div className="space-y-6">
      {/* Step 1 Identity & KYC Card */}
      <div className="rounded-xl border bg-card p-5 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2 text-foreground">
              <ShieldCheck className="h-5 w-5 text-success-600" />
              Step 1: Secure Identity &amp; Auto-KYC Verification
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Statutory verification of displaced citizen identity per DPDP Act 2023 and CIL Invariant BR-14.
            </p>
          </div>
          {otpVerified && (
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="bg-success-50 dark:bg-success-950/60 text-success-700 dark:text-success-400 border-success-300 text-xs font-semibold gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {hmacVerified ? 'HMAC-SHA256 Verified' : 'PAN Verified'}
              </Badge>
              <Badge variant="secondary" className="text-xs">
                DEC-3 Isolated Realm
              </Badge>
            </div>
          )}
        </div>

        {/* Input Identifier for PAN */}
        <div className="space-y-2 max-w-xl">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Permanent Account Number (PAN) *
          </Label>
          <div className="flex gap-2">
            <Input
              type="text"
              maxLength={10}
              placeholder="e.g. ABCDE1234F"
              value={showPan ? identifier : (isPanLocked ? maskedPan : identifier)}
              onChange={(e) => handleIdentifierChange(e.target.value)}
              disabled={isPanLocked || checking}
              aria-invalid={Boolean(identifierError)}
              aria-describedby={identifierError ? 'identifier-error' : undefined}
              className={`font-mono text-base uppercase tracking-wider ${
                identifierError ? 'border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0' : ''
              }`}
            />
            {isPanLocked ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPan(!showPan)}
                className="shrink-0 h-10 px-3 text-xs gap-1"
                title={showPan ? 'Mask PAN' : 'Reveal full PAN'}
              >
                {showPan ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPan ? 'Mask' : 'Show'}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleValidatePan}
                disabled={checking || identifier.length < 10}
                className="bg-success-600 hover:bg-success-700 shrink-0 font-medium"
              >
                {checking ? 'Validating PAN...' : 'Validate PAN'}
              </Button>
            )}
          </div>
          <div className="min-h-[1.25rem] mt-0.5">
            <p
              id="identifier-error"
              className={cn(
                'text-xs font-medium text-destructive-600 dark:text-destructive-400 flex items-center gap-1 leading-none',
                identifierError ? 'visible' : 'invisible'
              )}
              role="alert"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {identifierError || 'Placeholder'}
            </p>
          </div>
        </div>

        {/* Verified Demographics Preview Card */}
        {otpVerified && (
          <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
              <span>Verified Demographics Summary</span>
              <span className="text-xs text-success-600 dark:text-success-400 font-normal">Auto-filled from Master Registry</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Claimant Full Name</span>
                <span className="font-semibold text-foreground text-sm truncate block mt-0.5">{effectiveName || '—'}</span>
              </div>
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Father / Husband Name</span>
                <span className="font-semibold text-foreground text-sm truncate block mt-0.5">{effectiveFather || '—'}</span>
              </div>
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Date of Birth (DOB)</span>
                <span className="font-semibold text-foreground text-sm block mt-0.5">
                  {effectiveDob ? new Date(effectiveDob).toLocaleDateString('en-IN') : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Primary Mobile</span>
                <span className="font-mono font-semibold text-foreground text-sm block mt-0.5">{effectiveMobile || '—'}</span>
              </div>
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Aadhaar (Last 4)</span>
                <span className="font-mono font-semibold text-foreground text-sm block mt-0.5">{effectiveAadhaar || '•••• •••• ••••'}</span>
              </div>
              <div className="p-2.5 rounded bg-background border">
                <span className="text-muted-foreground block text-xs uppercase font-medium">Permanent Address</span>
                <span className="font-semibold text-foreground text-xs truncate block mt-0.5">{effectiveAddress || '—'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Returning Profile Detected Banner */}
        {detectedProfile && (
          <div className="rounded-md bg-success-500/10 border border-success-500/30 p-3 flex items-start gap-3 text-sm">
            <UserCheck className="h-5 w-5 text-success-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-success-700 dark:text-success-400">
                Returning Land Loser Master Profile Detected!
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Name: <span className="font-medium text-foreground">{detectedProfile.full_name}</span> | Name of the Father/Husband:{' '}
                <span className="font-medium text-foreground">{detectedProfile.father_husband_name}</span>
                <br />
                Demographics &amp; Bank RTGS details will be auto-filled for plot selection.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
