'use client'

import React, { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useTheme } from 'next-themes'
import { LogOut, ShieldCheck, Phone, LogIn, Bell, Sun, Moon } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import { citizenConfig } from '@/core/config/citizen.config'
import { LanguageSwitcher } from '@/localization/components/LanguageSwitcher'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface CitizenHeaderProps {
  citizen?: {
    id?: string
    full_name?: string | null
    pan_last4?: string | null
    kyc_status?: string | null
  } | null
  initialUnreadCount?: number
}

export function CitizenHeader({ citizen, initialUnreadCount }: CitizenHeaderProps) {
  const t = useAppTranslation('citizen')
  const { resolvedTheme, setTheme } = useTheme()
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const hasInitialCount = initialUnreadCount !== undefined
  const [initialCountTimestamp] = useState(() => (hasInitialCount ? Date.now() : undefined))

  const { data: unreadCount = initialUnreadCount ?? 0 } = useQuery<number>({
    queryKey: ['citizen_notifications_count'],
    queryFn: async () => {
      const res = await fetch('/api/citizen/notifications?countOnly=1')
      if (!res.ok) return 0
      const data = await res.json()
      return Number(data?.unread_count ?? 0)
    },
    enabled: Boolean(citizen?.id),
    initialData: initialUnreadCount,
    initialDataUpdatedAt: initialCountTimestamp,
    staleTime: 5 * 60 * 1000,
    refetchOnMount: !hasInitialCount,
    refetchOnWindowFocus: false,
  })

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
      <div className="hidden sm:block border-b border-border/40 bg-muted/40 px-4 py-1 text-xs text-muted-foreground">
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
              <Phone className="h-3 w-3 text-success-600 dark:text-success-400" />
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
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-500/10 border border-success-500/20 shadow-xs">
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
                    'text-xs font-semibold py-0 px-1.5 h-4',
                    !citizen
                      ? 'border-info-300 bg-info-50 text-info-700 dark:border-info-800 dark:bg-info-950/60 dark:text-info-300'
                      : isKycVerified
                      ? 'border-success-300 bg-success-50 text-success-700 dark:border-success-800 dark:bg-success-950/60 dark:text-success-300'
                      : 'border-warning-300 bg-warning-50 text-warning-700 dark:border-warning-800 dark:bg-warning-950/60 dark:text-warning-300'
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

        {/* Right actions: Language Switcher + Theme Toggle + Notifications + Citizen Login/Logout */}
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 rounded-lg border-border/80 bg-background/80 text-foreground/80 hover:bg-muted hover:text-foreground shadow-2xs shrink-0"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label={t('theme.toggle', 'Toggle dark mode')}
            title={t('theme.toggle', 'Toggle dark mode')}
          >
            <Sun className="h-4 w-4 hidden dark:block" />
            <Moon className="h-4 w-4 block dark:hidden" />
          </Button>

          {citizen && (
            <Link
              href="/citizen/notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-background/80 text-foreground/80 hover:bg-muted hover:text-foreground transition-colors shadow-2xs shrink-0"
              title={t('notifications.title', 'Notifications')}
              aria-label={t('notifications.title', 'Notifications')}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground font-mono animate-in zoom-in-50">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
          )}

          {citizen ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="h-9 gap-1.5 text-xs text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isLoggingOut ? t('actions.logging_out', 'Logging out…') : t('actions.logout', 'Logout')}
              </span>
            </Button>
          ) : (
            <Link
              href="/?portal=public"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-success-600 hover:bg-success-700 text-white px-3 text-xs font-semibold shadow-2xs transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{t('actions.citizen_login', 'Citizen Login')}</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
