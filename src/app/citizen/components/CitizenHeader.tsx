'use client'

import React, { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { LogOut, ShieldCheck, Phone } from 'lucide-react'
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
                    isKycVerified
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  )}
                >
                  <ShieldCheck className="h-2.5 w-2.5 mr-0.5 inline" />
                  {kycStatus}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-tight">
                {fullName} {panLast4 ? `(PAN •••• ${panLast4})` : ''}
              </p>
            </div>
          </Link>
        </div>

        {/* Right action: Logout only (Clean & minimal) */}
        <div className="flex items-center gap-2">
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
        </div>
      </div>
    </header>
  )
}
