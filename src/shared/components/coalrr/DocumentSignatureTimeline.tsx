'use client'

import * as React from 'react'
import { CheckCircle2, Loader2, Lock, PenTool, ShieldCheck } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

export interface DocumentSignatureRule {
  id?: string
  role?: string
  sig_permission?: string
  display_order?: number | null
  workflow_state?: string | null
  is_required?: boolean
}

export interface DocumentAppliedSignature {
  role?: string
  sig_permission?: string
  signatureText?: string
  userName?: string
  signedAt?: string
}

export interface DocumentSignatureTimelineProps {
  rules: DocumentSignatureRule[]
  appliedSignatures: DocumentAppliedSignature[]
  userPermissions: string[]
  userRoles: string[]
  userName: string
  currentState: string
  isSigning?: boolean
  onSign: (permission: string) => void
}

const permissionOf = (rule: DocumentSignatureRule) => rule.sig_permission || rule.role || ''

const matchesSignature = (
  signature: DocumentAppliedSignature,
  rule: DocumentSignatureRule,
) => {
  const permission = permissionOf(rule)
  return (
    (signature.sig_permission || signature.role) === permission ||
    signature.role === rule.sig_permission ||
    signature.sig_permission === rule.role
  )
}

/**
 * Sequential workflow-signature timeline. The ordering/permission rules are the
 * same ones the workspace has always enforced; only the presentation changes.
 */
export function DocumentSignatureTimeline({
  rules,
  appliedSignatures,
  userPermissions,
  userRoles,
  userName,
  currentState,
  isSigning = false,
  onSign,
}: DocumentSignatureTimelineProps) {
  const t = useAppTranslation('document_engine')

  const sortedRules = React.useMemo(
    () => [...rules].sort((a, b) => (a.display_order || 0) - (b.display_order || 0)),
    [rules],
  )

  if (sortedRules.length === 0) return null

  const signedCount = sortedRules.filter((rule) =>
    appliedSignatures.some((signature) => matchesSignature(signature, rule)),
  ).length
  const progress = Math.round((signedCount / sortedRules.length) * 100)

  return (
    <section className="space-y-4" aria-label={t('signatures.title', 'Workflow Signatures')}>
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-info-soft-foreground" />
            {t('signatures.title', 'Workflow Signatures')}
          </h3>
          <Badge variant="outline" className="border-info/40 bg-info-soft font-mono text-xs text-info-soft-foreground">
            {signedCount}/{sortedRules.length}
          </Badge>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-success transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t(
            'signatures.sequentialHint',
            'Signatures are applied in order — each step unlocks the next one.',
          )}
        </p>
      </header>

      <ol className="relative space-y-3 border-l border-border/70 pl-5">
        {sortedRules.map((rule, index) => {
          const permission = permissionOf(rule)
          const signedEntry = appliedSignatures.find((signature) =>
            matchesSignature(signature, rule),
          )
          const isSigned = Boolean(signedEntry)

          // Sequential unlock: every earlier required step must be signed first.
          let isUnlocked = true
          let blockedByRole = ''
          const isDraftingOrPrep =
            currentState.toLowerCase() === 'drafting' ||
            Boolean(rule.workflow_state && String(rule.workflow_state).toUpperCase().includes('PREPARATION'))

          for (let k = 0; k < index; k++) {
            const previous = sortedRules[k]
            const previousPermission = permissionOf(previous)
            const previousIsPrep =
              previous.workflow_state &&
              String(previous.workflow_state).toUpperCase().includes('PREPARATION')

            // Co-equal unit roles (Form-VII / Form-II) may sign in any order while drafting.
            const isCoEqualDraftingPair =
              isDraftingOrPrep &&
              (previousIsPrep || String(previous.workflow_state).toLowerCase() === 'drafting') &&
              (String(rule.sig_permission).includes('form_vii') ||
                String(previousPermission).includes('form_vii') ||
                String(rule.sig_permission).includes('form_ii') ||
                String(previousPermission).includes('form_ii'))

            if (isCoEqualDraftingPair) continue

            if (
              previous.is_required &&
              !appliedSignatures.some((signature) =>
                matchesSignature(signature, previous),
              )
            ) {
              isUnlocked = false
              blockedByRole = previousPermission
              break
            }
          }

          const canCurrentUserSign =
            userPermissions.includes(permission) ||
            userPermissions.includes('document.sign') ||
            userPermissions.includes('*') ||
            userRoles.some((role) => {
              const normalized = role.toLowerCase().replace(/[^a-z0-9]/g, '')
              return normalized.includes('admin') || normalized.includes('super')
            })

          const label = permission.includes('.sign.')
            ? permission.split('.sign.')[1].replace(/_/g, ' ')
            : permission.replace(/_/g, ' ')

          const isActionable = !isSigned && isUnlocked && canCurrentUserSign

          return (
            <li key={rule.id || rule.role || permission || index} className="relative">
              <span
                className={cn(
                  'absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full border-2 bg-background text-[10px] font-bold',
                  isSigned && 'border-success bg-success-solid text-success-foreground',
                  isActionable && 'border-info bg-info-solid text-info-foreground',
                  !isSigned && !isActionable && 'border-border text-muted-foreground',
                )}
                aria-hidden
              >
                {isSigned ? <CheckCircle2 className="h-3 w-3" /> : index + 1}
              </span>

              <div
                className={cn(
                  'overflow-hidden rounded-lg border bg-card transition-colors',
                  isSigned && 'border-success/40',
                  isActionable && 'border-info/50 ring-2 ring-info/20',
                  !isSigned && !isActionable && 'border-border/60',
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
                  <span className="truncate text-xs font-bold uppercase tracking-wide text-foreground">
                    {label}
                  </span>
                  {isSigned ? (
                    <Badge className="bg-success-solid text-xs text-success-foreground">
                      {t('signatures.signed', 'Signed')}
                    </Badge>
                  ) : isActionable ? (
                    <Badge className="bg-info-solid text-xs text-info-foreground">
                      {t('signatures.actionRequired', 'Action required')}
                    </Badge>
                  ) : !isUnlocked ? (
                    <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                      {t('signatures.locked', 'Locked')}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-warning/40 bg-warning-soft text-xs font-normal text-warning-soft-foreground"
                    >
                      {t('signatures.awaitingSignee', 'Awaiting signee')}
                    </Badge>
                  )}
                </div>

                <div className="space-y-2 px-3 py-2.5">
                  {isSigned && signedEntry ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">{t('signatures.signedBy', 'Signed by')}</span>
                        <span className="truncate font-semibold text-foreground">
                          {signedEntry.signatureText || signedEntry.userName || '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-1.5 text-xs">
                        <span className="text-muted-foreground">{t('signatures.timestamp', 'Timestamp')}</span>
                        <span className="font-mono font-medium text-success-soft-foreground">
                          {signedEntry.signedAt ? new Date(signedEntry.signedAt).toLocaleString('en-IN') : '—'}
                        </span>
                      </div>
                    </>
                  ) : !isUnlocked ? (
                    <p className="flex items-center gap-1.5 text-xs italic text-muted-foreground">
                      <Lock className="h-3 w-3" />
                      {t('signatures.unlocksAfter', {
                        step: index,
                        defaultValue: 'Unlocks after step {step} is signed.',
                      })}
                      {blockedByRole && <span className="font-mono not-italic">{blockedByRole}</span>}
                    </p>
                  ) : isActionable ? (
                    <>
                      <div className="flex items-center justify-between gap-2 rounded-md border border-info/30 bg-info-soft/60 px-2 py-1.5 text-xs">
                        <span className="text-muted-foreground">{t('signatures.signee', 'Signing as')}</span>
                        <span className="truncate font-semibold text-foreground">{userName}</span>
                      </div>
                      <Button
                        size="sm"
                        className="h-8 w-full gap-1.5 bg-info-solid text-xs text-info-foreground hover:bg-info-solid/90"
                        disabled={isSigning}
                        onClick={() => onSign(permission)}
                      >
                        {isSigning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PenTool className="h-3.5 w-3.5" />
                        )}
                        {t('signatures.signAs', {
                          role: label,
                          defaultValue: 'Sign as {role}',
                        })}
                      </Button>
                    </>
                  ) : (
                    <p className="rounded-md bg-warning-soft px-2 py-1.5 text-xs text-warning-soft-foreground">
                      {t('signatures.requiresPermission', 'Requires permission')}{' '}
                      <code className="rounded bg-warning-soft-foreground/10 px-1 font-mono font-bold">
                        {permission}
                      </code>
                    </p>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
