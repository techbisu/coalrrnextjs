'use client'

import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { toast } from 'sonner'
import {
  CheckCircle2,
  UserX,
  UserCheck,
  ShieldCheck,
  Building,
  MapPin,
  Mail,
  Phone,
  Calendar,
  Loader2,
  AlertTriangle,
} from 'lucide-react'
import {
  approveUserRegistrationAction,
  rejectUserRegistrationAction,
} from '@/modules/admin/users/presentation/actions'
import { inferScopeFromDesignation } from '@/core/config/user-scope.config'

export interface UnverifiedUserCandidate {
  id: string | number
  name: string
  email?: string | null
  mobile?: string | null
  employee_id?: string | null
  username?: string | null
  designation?: string | null
  scope?: {
    scopeLevel: string
    areaCd?: string | null
    mineCd?: string | null
  }
  tenant_name?: string | null
  role?: string | null
  entry_ts?: string | Date | null
  entryTs?: string | Date | null
  verified_at?: string | Date | null
}

interface CanonicalRoleOption {
  name: string
  label: string
  tier: 'UNIT' | 'AREA' | 'HQ'
  description: string
}

const CANONICAL_ROLE_OPTIONS: CanonicalRoleOption[] = [
  // UNIT
  { name: 'Surveyor', label: 'Surveyor', tier: 'UNIT', description: 'Colliery & land boundary surveyor' },
  { name: 'Unit Officer', label: 'Unit Officer', tier: 'UNIT', description: 'Colliery operational officer' },
  { name: 'Colliery Manager', label: 'Colliery Manager', tier: 'UNIT', description: 'Colliery mine manager & in-charge' },
  { name: 'Project Agent', label: 'Project Agent', tier: 'UNIT', description: 'Colliery agent & project officer' },
  { name: 'Land Clerk', label: 'Land Clerk', tier: 'UNIT', description: 'Unit land records & revenue clerk' },
  { name: 'Deo', label: 'DEO', tier: 'UNIT', description: 'Data entry operator (Unit)' },

  // AREA
  { name: 'Area Land Officer', label: 'Area Land Officer', tier: 'AREA', description: 'Area Land & Estate departmental officer' },
  { name: 'Area Land Cell Member', label: 'Area Land Cell Member', tier: 'AREA', description: 'Area Land Cell review committee member' },
  { name: 'Area General Manager', label: 'Area General Manager', tier: 'AREA', description: 'Area General Manager (Apex Area Authority)' },
  { name: 'Area Finance Manager', label: 'Area Finance Manager', tier: 'AREA', description: 'Area Finance & Accounts manager' },
  { name: 'Area Officer', label: 'Area Officer', tier: 'AREA', description: 'Area operational officer' },

  // HQ (L&RE Department Only per ADR DEC-56)
  { name: 'Land Officer LRE', label: 'Land Officer (L&RE)', tier: 'HQ', description: 'Corporate HQ Land & Revenue Department Officer' },
  { name: 'GM LRE', label: 'General Manager (L&RE)', tier: 'HQ', description: 'General Manager, Corporate L&RE Department' },
]

function inferDefaultRoles(designation?: string | null): string[] {
  if (!designation) return []
  const norm = designation.trim().toLowerCase()
  if (norm.includes('surveyor')) return ['Surveyor']
  if (norm.includes('colliery manager') || norm.includes('mine manager')) return ['Colliery Manager']
  if (norm.includes('project agent')) return ['Project Agent']
  if (norm.includes('land clerk') || norm.includes('revenue inspector') || norm.includes('dealing assistant')) return ['Land Clerk']
  if (norm.includes('unit personnel') || norm.includes('unit officer')) return ['Unit Officer']
  if (norm.includes('unit deo') || norm.includes('deo')) return ['Deo']
  if (norm.includes('area land officer') || norm.includes('area revenue')) return ['Area Land Officer']
  if (norm.includes('area land cell')) return ['Area Land Cell Member']
  if (norm.includes('area general manager') || norm.includes('area gm')) return ['Area General Manager']
  if (norm.includes('area finance')) return ['Area Finance Manager']
  if (norm.includes('area project') || norm.includes('area officer')) return ['Area Officer']
  if (norm.includes('general manager (l&re)') || norm.includes('gm (l&re)') || norm.includes('gm lre')) return ['GM LRE']
  if (norm.includes('land officer (l&re)') || norm.includes('l&re') || norm.includes('land & revenue')) return ['Land Officer LRE']
  return []
}

interface ApproveUserDialogProps {
  user: UnverifiedUserCandidate
  trigger?: React.ReactNode
  onSuccess?: () => void
}

export function ApproveUserDialog({ user, trigger, onSuccess }: ApproveUserDialogProps) {
  const [open, setOpen] = React.useState(false)
  const [selectedRoles, setSelectedRoles] = React.useState<Set<string>>(new Set())
  const [isApproving, setIsApproving] = React.useState(false)
  const [isRejecting, setIsRejecting] = React.useState(false)
  const [isRejectMode, setIsRejectMode] = React.useState(false)
  const [rejectReason, setRejectReason] = React.useState('')

  // Inferred scope from scope object or designation
  const effectiveScope =
    user.scope?.scopeLevel ||
    (user.designation ? inferScopeFromDesignation(user.designation) : null) ||
    'UNIT'

  // Initialize selected roles when dialog opens
  React.useEffect(() => {
    if (open) {
      setIsRejectMode(false)
      setRejectReason('')
      const defaults = inferDefaultRoles(user.designation)
      setSelectedRoles(new Set(defaults))
    }
  }, [open, user.designation])

  const toggleRole = (roleName: string) => {
    setSelectedRoles((prev) => {
      const next = new Set(prev)
      if (next.has(roleName)) {
        next.delete(roleName)
      } else {
        next.add(roleName)
      }
      return next
    })
  }

  const handleApprove = async () => {
    if (selectedRoles.size === 0) {
      toast.error('Please select at least one role to grant before approving.')
      return
    }

    try {
      setIsApproving(true)
      const res = await approveUserRegistrationAction(String(user.id), Array.from(selectedRoles))
      if (res.error) {
        throw new Error(res.error)
      }
      toast.success(`Official account approved and activated for ${user.name}`)
      setOpen(false)
      onSuccess?.()
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve registration')
    } finally {
      setIsApproving(false)
    }
  }

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      toast.error('Please specify a rejection reason for the statutory audit trail.')
      return
    }

    try {
      setIsRejecting(true)
      const res = await rejectUserRegistrationAction(String(user.id), rejectReason.trim())
      if (res.error) {
        throw new Error(res.error)
      }
      toast.info(`Registration application rejected for ${user.name}`)
      setOpen(false)
      onSuccess?.()
    } catch (err: any) {
      toast.error(err.message || 'Failed to reject registration')
    } finally {
      setIsRejecting(false)
    }
  }

  const registrationDate = user.entry_ts || user.entryTs
  const formattedDate = registrationDate
    ? new Date(registrationDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ? (
          trigger
        ) : (
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-warning/40 text-warning hover:bg-warning/10">
            <UserCheck className="h-3.5 w-3.5" />
            Review & Approve
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg">Review ECL Officer Registration</DialogTitle>
              <DialogDescription>
                Verify applicant credentials, posting jurisdiction, and assign operational roles.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Candidate Bio Header Card */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b">
              <div>
                <h4 className="font-semibold text-base text-foreground">{user.name}</h4>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {user.employee_id && (
                    <Badge variant="outline" className="font-mono text-xs font-semibold bg-muted/50">
                      EIS: {user.employee_id}
                    </Badge>
                  )}
                  {user.username && (
                    <Badge variant="secondary" className="font-mono text-xs">
                      @{user.username}
                    </Badge>
                  )}
                  <Badge variant="destructive" className="text-xs">
                    Pending Verification
                  </Badge>
                </div>
              </div>

              <div>
                {effectiveScope === 'UNIT' && (
                  <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-medium">
                    UNIT LEVEL
                  </Badge>
                )}
                {effectiveScope === 'AREA' && (
                  <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30 font-medium">
                    AREA LEVEL
                  </Badge>
                )}
                {effectiveScope === 'HQ' && (
                  <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30 font-medium">
                    CORPORATE HQ (L&RE)
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Building className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>
                  <strong className="text-foreground">Designation:</strong> {user.designation || 'Not specified'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>
                  <strong className="text-foreground">Registered:</strong> {formattedDate}
                </span>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">
                  <strong className="text-foreground">Email:</strong> {user.email || '—'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>
                  <strong className="text-foreground">Mobile:</strong> {user.mobile || '—'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground sm:col-span-2">
                <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>
                  <strong className="text-foreground">Posting Location:</strong>{' '}
                  {effectiveScope === 'HQ' ? (
                    'Corporate Headquarters (Sanctoria) — Land & Revenue Department (ADR DEC-56)'
                  ) : (
                    <>
                      Area: <span className="text-foreground font-medium">{user.scope?.areaCd || 'Assigned Area'}</span>
                      {effectiveScope === 'UNIT' && (
                        <>
                          {' '}
                          | Colliery/Mine:{' '}
                          <span className="text-foreground font-medium">{user.scope?.mineCd || 'Assigned Mine'}</span>
                        </>
                      )}
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          {!isRejectMode ? (
            /* Role Selection Section */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">Assign Canonical System Roles</h4>
                  <p className="text-xs text-muted-foreground">
                    Select official authorization roles to grant upon activation.
                  </p>
                </div>
                <Badge variant="outline" className="text-xs">
                  {selectedRoles.size} selected
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-1 border rounded-lg bg-muted/20">
                {CANONICAL_ROLE_OPTIONS.map((opt) => {
                  const isChecked = selectedRoles.has(opt.name)
                  return (
                    <div
                      key={opt.name}
                      onClick={() => toggleRole(opt.name)}
                      className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                        isChecked
                          ? 'border-primary/50 bg-primary/5 dark:bg-primary/10'
                          : 'border-border/60 hover:bg-muted/40'
                      }`}
                    >
                      <Checkbox
                        id={`role-${opt.name}`}
                        checked={isChecked}
                        onCheckedChange={() => toggleRole(opt.name)}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5 text-left">
                        <div className="flex items-center gap-1.5">
                          <Label
                            htmlFor={`role-${opt.name}`}
                            className="text-xs font-semibold cursor-pointer text-foreground"
                          >
                            {opt.label}
                          </Label>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full border bg-background text-muted-foreground font-mono">
                            {opt.tier}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-snug">{opt.description}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            /* Rejection Reason Form */
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" />
                <h4 className="text-sm font-semibold">Reject Registration Application</h4>
              </div>
              <p className="text-xs text-muted-foreground">
                Please provide the justification for rejecting this application. This remark will be permanently logged
                in the statutory audit trail.
              </p>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Staff credentials could not be physically verified against ECL HRMS master roll."
                className="text-xs min-h-[90px] bg-background"
              />
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t">
          {!isRejectMode ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10 text-xs gap-1.5 w-full sm:w-auto"
                onClick={() => setIsRejectMode(true)}
                disabled={isApproving}
              >
                <UserX className="h-3.5 w-3.5" />
                Reject Registration...
              </Button>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOpen(false)}
                  disabled={isApproving}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  onClick={handleApprove}
                  disabled={isApproving}
                >
                  {isApproving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Approve & Activate Account
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsRejectMode(false)}
                disabled={isRejecting}
              >
                Back to Review
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="gap-1.5"
                onClick={handleReject}
                disabled={isRejecting}
              >
                {isRejecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserX className="h-3.5 w-3.5" />}
                Confirm Rejection
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
