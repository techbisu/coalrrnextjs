'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, MapPin, Phone, Mail, Shield } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/shared/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { Badge } from '@/shared/components/ui/badge'

export interface UserInfoBadgeProps {
  userId?: number | string
  user?: {
    id?: number | string
    name?: string
    designation?: string
    mobile?: string
    email?: string
    area_name?: string
    colliery_name?: string
  } | null
  role?: string
  className?: string
}

function getInitials(name?: string): string {
  if (!name) return 'OFF'
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
}

// Canonical role display labels (Plan 14.10 — replaces hardcoded legacy map).
// Keys are UPPER_SNAKE_CASE role.name values per rbac.config ROLE_NAMES;
// matching is case-insensitive to also resolve legacy Title Case rows.
const CANONICAL_ROLE_LABELS: Record<string, string> = {
  land_clerk: 'Land Clerk / Revenue Inspector',
  unit_surveyor: 'Unit Surveyor',
  colliery_manager: 'Colliery / Project Manager',
  project_agent: 'Project / Colliery Agent',
  unit_deo: 'Data Entry Operator (DEO)',
  area_land_officer: 'Area Land Dealing Officer (ALDO)',
  area_land_cell_member: 'Area Land Cell Committee Member',
  area_finance_manager: 'Area Finance Manager (AFM)',
  area_general_manager: 'Area General Manager (AGM)',
  land_officer_lre: 'Land Officer (L&RE HQ)',
  gm_lre: 'General Manager (Land & Revenue HQ)',
  super_administrator: 'System Super Administrator',
  citizen: 'Citizen / Landowner Nominee',
}

function formatRoleLabel(roleStr?: string): string {
  if (!roleStr) return 'Officer'
  const normalized = roleStr.toLowerCase().replace(/[\s_-]+/g, '_')
  const canonical = CANONICAL_ROLE_LABELS[normalized]
  if (canonical) return canonical
  return roleStr
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase())
}

export function UserInfoBadge({ userId: directUserId, user: passedUser, role, className = '' }: UserInfoBadgeProps) {
  const resolvedUserId = directUserId || passedUser?.id

  // Fetch authentic user profile from /api/users/[id]
  const { data: fetchedUser } = useQuery({
    queryKey: ['user-profile', resolvedUserId],
    queryFn: async () => {
      if (!resolvedUserId) return null
      const res = await fetch(`/api/users/${resolvedUserId}`)
      if (!res.ok) return null
      return res.json()
    },
    enabled: Boolean(resolvedUserId),
    staleTime: 1000 * 60 * 5, // 5 minutes
  })

  // Merge authentic fetched profile over passed user props
  const activeUser = fetchedUser || passedUser

  // ONLY render when real user data with a name exists
  if (!activeUser || !activeUser.name) {
    if (!role) return null
    return <span className="font-semibold text-foreground dark:text-foreground">{formatRoleLabel(role)}</span>
  }

  // If user.name is purely numeric (e.g. "5"), resolve to human readable title
  const rawNameStr = String(activeUser.name).trim()
  const isNumericName = /^\d+$/.test(rawNameStr)
  const userName = isNumericName
    ? (role ? formatRoleLabel(role) : `Officer (ID: ${rawNameStr})`)
    : rawNameStr

  const userDesignation = activeUser.designation || activeUser.role_name || (role ? formatRoleLabel(role) : undefined)
  const initials = getInitials(userName)
  const userId = activeUser.id ? String(activeUser.id) : null

  // Use authentic role_name from auth DB, fallback to role prop if not "Drafting" state
  const cleanRole = activeUser.role_name || (role && role.toLowerCase() !== 'drafting' ? role : undefined)

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-foreground hover:text-info-soft-foreground dark:text-foreground dark:hover:text-info transition-colors ${className}`}>
            <Avatar className="h-4.5 w-4.5 border border-info shrink-0">
              <AvatarFallback className="text-xs font-bold bg-info-solid text-info-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <span>{userName}</span>
            {userDesignation && (
              <span className="text-xs text-muted-foreground font-normal">
                ({userDesignation})
              </span>
            )}
          </span>
        </TooltipTrigger>

        <TooltipContent side="top" sideOffset={6} className="p-3.5 w-72 text-xs space-y-2.5 border border-border bg-foreground text-background shadow-2xl rounded-xl z-50">
          <div className="flex items-center gap-2.5 border-b pb-2.5 border-border">
            <Avatar className="h-9 w-9 border-2 border-info shrink-0">
              <AvatarFallback className="text-xs font-bold bg-info-solid text-info-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p className="font-bold text-white text-xs truncate">{userName}</p>
                {userId && (
                  <Badge variant="outline" className="text-xs font-mono border-border text-muted-foreground px-1.5 py-0">
                    ID: {userId}
                  </Badge>
                )}
              </div>
              {userDesignation && (
                <p className="text-xs text-info font-medium truncate">{userDesignation}</p>
              )}
            </div>
          </div>

          <div className="space-y-2 text-muted-foreground text-xs ">
            {cleanRole && (
              <div className="flex items-center gap-2">
                <Shield className="h-3.5 w-3.5 shrink-0 text-info" />
                <span>Role: <strong className="text-white">{formatRoleLabel(cleanRole)}</strong></span>
              </div>
            )}
            {activeUser.area_name && (
              <div className="flex items-center gap-2">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-warning" />
                <span className="truncate">Area: <strong className="text-white">{activeUser.area_name}</strong></span>
              </div>
            )}
            {activeUser.colliery_name && activeUser.colliery_name !== activeUser.area_name && (
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-success" />
                <span className="truncate">Colliery / Unit: <strong className="text-white">{activeUser.colliery_name}</strong></span>
              </div>
            )}
            {activeUser.mobile && (
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-info-soft-foreground" />
                <span>Mobile: <strong className="text-white">{activeUser.mobile}</strong></span>
              </div>
            )}
            {activeUser.email && (
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-destructive" />
                <span className="truncate text-background/90">{activeUser.email}</span>
              </div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
