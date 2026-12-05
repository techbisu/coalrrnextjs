'use client'

import * as React from 'react'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { usePermission } from '@/core/authorization/hooks'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { ViewSkeleton } from './ViewSkeleton'

export interface PermissionGateProps {
  /** Permission key, or a list evaluated as OR (any-of). */
  permission: string | readonly string[]
  children: React.ReactNode
}

/**
 * Renders a subtree only when the current user holds the required permission.
 *
 * Three states, not two: `useAuth()` resolves asynchronously through React
 * Query, so `hasPermission` is `false` during the first render. Treating that
 * as a denial flashes "Access restricted" at authorized users, so the loading
 * state renders a skeleton instead.
 *
 * Because the gate returns before rendering `children`, a `next/dynamic` child
 * placed inside it is never invoked for a denied user — the module chunk is not
 * requested and the view's mount-time queries never fire.
 */
export function PermissionGate({ permission, children }: PermissionGateProps) {
  const { isLoading } = useAuth()
  const { hasPermission, hasAnyPermission } = usePermission()
  const t = useAppTranslation('common')

  if (isLoading) {
    return <ViewSkeleton />
  }

  const allowed =
    typeof permission === 'string'
      ? hasPermission(permission)
      : hasAnyPermission([...permission])

  if (allowed) {
    return <>{children}</>
  }

  const permissionLabel = typeof permission === 'string' ? permission : permission.join(' | ')

  return (
    <div
      data-testid="no-access-notice"
      className="flex min-h-[420px] w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card p-8 text-center"
      role="alert"
    >
      <div className="rounded-full bg-destructive/10 p-3">
        <ShieldAlert className="h-6 w-6 text-destructive" />
      </div>
      <h2 className="text-base font-semibold text-foreground">
        {t('access.denied_title', 'Access restricted')}
      </h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {t(
          'access.denied_desc',
          'You do not have permission to view this module. Contact an administrator if you believe this is incorrect.'
        )}
      </p>
      <code className="rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">
        {permissionLabel}
      </code>
    </div>
  )
}
