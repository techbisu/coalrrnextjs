'use client'

import * as React from 'react'
import { MapPin, Building2, ShieldCheck, Landmark } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import { UserScopeService, type UserScopeDetails } from '@/core/authorization/services/UserScopeService'
import type { AuthUser } from '@/core/authorization/providers/AuthProvider'

export interface UserScopeBadgeProps {
  scope?: UserScopeDetails | null
  user?: AuthUser | null
  compact?: boolean
  className?: string
}

export function UserScopeBadge({ scope, user, compact = false, className }: UserScopeBadgeProps) {
  const details = scope || (user ? UserScopeService.resolveScopeDetails(user) : null)

  if (!details) return null

  // Determine appropriate icon, colors, and badge styling based on scope level
  const getBadgeMeta = () => {
    switch (details.scope_level) {
      case 'UNIT':
        return {
          Icon: MapPin,
          iconClass: 'text-sky-600 dark:text-sky-400',
          chipText: 'Unit',
          chipClass: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
          tooltip: `Operational Scope: ${details.display_text} (Unit Level)`,
        }
      case 'AREA':
        return {
          Icon: Building2,
          iconClass: 'text-indigo-600 dark:text-indigo-400',
          chipText: 'Area',
          chipClass: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
          tooltip: `Operational Scope: ${details.display_text} (Area Level)`,
        }
      case 'BOARD':
        return {
          Icon: Landmark,
          iconClass: 'text-purple-600 dark:text-purple-400',
          chipText: 'Board',
          chipClass: 'border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300',
          tooltip: `Operational Scope: ${details.display_text} (Board Office)`,
        }
      case 'SYSTEM':
        return {
          Icon: ShieldCheck,
          iconClass: 'text-amber-600 dark:text-amber-400',
          chipText: 'All Scopes',
          chipClass: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
          tooltip: `Operational Scope: Corporate HQ (Full Privileges / All Scopes)`,
        }
      case 'HQ':
      default:
        return {
          Icon: Building2,
          iconClass: 'text-emerald-600 dark:text-emerald-400',
          chipText: 'HQ',
          chipClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
          tooltip: `Operational Scope: ${details.display_text || 'ECL Corporate HQ'} (HQ Level)`,
        }
    }
  }

  const { Icon, iconClass, chipText, chipClass, tooltip } = getBadgeMeta()

  // Compact layout (used inside profile dropdown menu or mobile cards)
  if (compact) {
    return (
      <div
        className={cn(
          'flex items-center gap-2 rounded-md border border-border/70 bg-muted/40 px-2 py-1.5 text-xs text-foreground',
          className
        )}
        title={tooltip}
      >
        <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClass)} />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground truncate text-xs leading-snug">
            {details.display_text}
          </p>
          {details.sub_label && details.sub_label !== details.display_text && (
            <p className="text-[11px] text-muted-foreground truncate leading-none mt-0.5">
              {details.sub_label}
            </p>
          )}
        </div>
        <Badge
          variant="outline"
          className={cn('h-4 px-1 text-[9px] font-mono uppercase font-semibold shrink-0', chipClass)}
        >
          {chipText}
        </Badge>
      </div>
    )
  }

  // Enterprise Topbar Pill layout
  return (
    <div
      className={cn(
        'group inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/80 py-1 pl-2 pr-1.5 text-xs text-foreground shadow-2xs backdrop-blur-xs transition-colors hover:bg-muted/60',
        className
      )}
      title={tooltip}
      aria-label={tooltip}
    >
      <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClass)} />
      
      {/* Unit Level Scope: "Area Name • Unit Name" */}
      {details.scope_level === 'UNIT' ? (
        <div className="flex items-center gap-1 max-w-[280px] sm:max-w-[320px]">
          <span className="font-semibold text-foreground truncate">
            {details.area_name || 'Area'}
          </span>
          <span className="text-muted-foreground/60 shrink-0">•</span>
          <span className="font-medium text-foreground/90 truncate">
            {details.unit_name || 'Unit'}
          </span>
        </div>
      ) : details.scope_level === 'AREA' ? (
        /* Area Level Scope: "Area Name" */
        <span className="font-semibold text-foreground max-w-[200px] truncate">
          {details.area_name || details.display_text}
        </span>
      ) : (
        /* HQ, Board, System Admin Scopes */
        <span className="font-semibold text-foreground max-w-[200px] truncate">
          {details.display_text}
        </span>
      )}

      <Badge
        variant="outline"
        className={cn(
          'ml-0.5 h-4 px-1.5 text-[9px] font-mono font-semibold uppercase tracking-wider shrink-0 transition-colors',
          chipClass
        )}
      >
        {chipText}
      </Badge>
    </div>
  )
}
