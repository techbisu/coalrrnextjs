'use client'

import React, { useState, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { LogOut, ShieldCheck, Phone, BookOpen, ExternalLink, LogIn, Bell } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import { citizenConfig } from '@/core/config/citizen.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface CitizenHeaderProps {
  citizen?: {
    id?: string
    full_name?: string | null
    pan_last4?: string | null
    kyc_status?: string | null
  } | null
}

export function CitizenHeader({ citizen }: CitizenHeaderProps) {
  const t = useAppTranslation('citizen')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [unreadCount, setUnreadCount] = useState<number>(0)

  useEffect(() => {
    if (!citizen?.id) return
    let isMounted = true
    fetch('/api/citizen/notifications?limit=1')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.unread_count != null) {
          setUnreadCount(Number(data.unread_count))
        }
      })
      .catch(() => {})
    return () => {
      isMounted = false
    }
  }, [citizen?.id])

  const fullName = citizen?.full_name || 'Citizen'
  const panLast4 = citizen?.pan_last4 || ''
  const kycStatus = citizen?.kyc_status || 'PENDING'
  const isKycVerified = kycStatus === 'VERIFIED'

  async function handleLogout() {
    try {
      setIsLoggingOut(true)
      await fetch('/api/citizen/auth/logout', { method: 'POST' })
    } catch {
      // Ignore network failure on logout
    } finally {
      window.location.href = '/'
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-card/95 backdrop-blur-md shadow-2xs">
      {/* Top micro statutory banner */}
      <div className="hidden sm:block border-b border-border/40 bg-muted/40 px-4 py-1 text-[11px] text-muted-foreground">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground/80">{citizenConfig.company.govtOfIndiaEn}</span>
            <span>•</span>
            <span>{citizenConfig.company.ministryNameEn}</span>
            <span>•</span>
            <span>{citizenConfig.company.nameEn}</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
              className="flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <Phone className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              <span>Helpline: {citizenConfig.contact.tollFreeHelpline}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main minimal header: Logo + User Profile + Logout */}
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        {/* Brand identity & User profile */}
        <div className="flex items-center gap-3">
          <Link
            href="/citizen"
            className="flex items-center gap-3 group transition-opacity hover:opacity-90"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20 shadow-xs">
              <Image
                src={citizenConfig.company.logoUrl}
                alt={citizenConfig.company.shortName}
                width={36}
                height={36}
                priority
                unoptimized
                className="h-full w-full object-contain p-1"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-foreground">
                  {citizenConfig.portal.name}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] font-semibold py-0 px-1.5 h-4',
                    !citizen
                      ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : isKycVerified
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  )}
                >
                  <ShieldCheck className="h-2.5 w-2.5 mr-0.5 inline" />
                  {citizen ? kycStatus : 'PUBLIC'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-tight">
                {citizen ? `${fullName} ${panLast4 ? `(PAN •••• ${panLast4})` : ''}` : 'Public Citizen Portal'}
              </p>
            </div>
          </Link>
        </div>

        {/* Right actions: Notifications + User Manual + Citizen Login/Logout */}
        <div className="flex items-center gap-2">
          {citizen && (
            <Link
              href="/citizen/notifications"
              className="relative inline-flex items-center justify-center rounded-lg border border-border/80 bg-background/80 p-1.5 text-foreground/80 hover:bg-muted hover:text-foreground transition-colors shadow-2xs"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground font-mono animate-in zoom-in-50">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
          )}

          <Link
            href="/citizen/manual"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 text-xs font-medium text-foreground/80 hover:bg-muted hover:text-foreground transition-colors shadow-2xs"
            title="Open Citizen User Manual in a new tab"
          >
            <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">User Manual</span>
            <ExternalLink className="h-3 w-3 text-muted-foreground opacity-70" />
          </Link>

          {citizen ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="gap-1.5 text-xs text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isLoggingOut ? t('actions.logging_out', 'Logging out…') : t('actions.logout', 'Logout')}
              </span>
            </Button>
          ) : (
            <Link
              href="/?portal=public"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold shadow-2xs transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Citizen Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
