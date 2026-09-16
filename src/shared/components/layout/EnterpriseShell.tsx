'use client'

import * as React from 'react'
import { useRouter, usePathname } from 'next/navigation'
import {
  LayoutDashboard, Map, FileText, Calculator, Lock, Users,
  Inbox, ClipboardList, Home, UserPlus, Briefcase, UserCheck, Menu, X, Mountain, ChevronRight, Building2, LogOut, Settings,  Database, ShieldCheck, Globe, MapPin } from 'lucide-react'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { SidebarHeader, SidebarContent, SidebarFooter } from '@/shared/components/ui/sidebar'
import packageJson from '../../../../package.json'
import { cn } from '@/lib/utils'

import { LanguageSwitcher } from '@/localization/components/LanguageSwitcher'
import { NotificationCenter } from '@/shared/components/notifications/NotificationCenter'
import { AuthView } from '@/shared/components/coalrr/views/AuthView'
import { NAV_ITEMS as CANONICAL_NAV_ITEMS } from '@/lib/constants/navigation'

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, Map, FileText, Calculator, Lock, Users, Inbox, ClipboardList,
  Home, UserPlus, Briefcase, UserCheck, Settings, ShieldCheck, Database, Globe, MapPin
}

/**
 * Module badge labels come from the canonical NAV_ITEMS (lib/constants/navigation.ts)
 * so the sidebar can never drift from the spec again (M1-M10). `module` here is
 * only a fallback for shell-only entries like the Admin section.
 */
const CANONICAL_MODULE: Record<string, string> = Object.fromEntries(
  CANONICAL_NAV_ITEMS.map((item) => [item.key, item.module])
)

type ShellNavItem = {
  key: string
  icon: string
  portals: Array<'ecl' | 'public'>
  module?: string
  permission?: string
}

const NAV_ITEMS: ShellNavItem[] = [
  { key: 'dashboard', icon: 'LayoutDashboard', portals: ['ecl', 'public'] },
  { key: 'project-master', icon: 'Map', portals: ['ecl'] },
  { key: 'paf-census', icon: 'Users', portals: ['ecl'] },
  { key: 'rnr-asset', icon: 'Home', portals: ['ecl'] },
  { key: 'acquisition', icon: 'FileText', portals: ['ecl'] },
  { key: 'form-i-wizard', icon: 'ClipboardList', portals: ['ecl', 'public'] },
  { key: 'nomination', icon: 'UserPlus', portals: ['ecl', 'public'] },
  { key: 'payroll-builder', icon: 'Calculator', portals: ['ecl'] },
  { key: 'payment-ledger', icon: 'Lock', portals: ['ecl'] },
  { key: 'possession', icon: 'MapPin', portals: ['ecl'] },
  { key: 'employment', icon: 'Briefcase', portals: ['ecl', 'public'] },
  { key: 'workflow-inbox', icon: 'Inbox', portals: ['ecl'] },
  { key: 'admin-settings', icon: 'Settings', portals: ['ecl'], module: 'Admin', permission: 'project.view' },
  { key: 'admin-audit', icon: 'ClipboardList', portals: ['ecl'], module: 'Admin', permission: 'project.view' },
  { key: 'admin-users', icon: 'Users', portals: ['ecl'], module: 'Admin', permission: 'admin.users.view' },
  { key: 'admin-roles', icon: 'ShieldCheck', portals: ['ecl'], module: 'Admin', permission: 'admin.roles.view' },
  { key: 'admin-master', icon: 'Database', portals: ['ecl'], module: 'Admin', permission: 'project.view' },
  { key: 'admin-localization', icon: 'Globe', portals: ['ecl'], module: 'Admin', permission: 'project.view' },
]

export const ROUTE_MAP: Record<string, string> = {
  'dashboard': '/',
  'acquisition': '/proposals',
  'payroll-builder': '/payrolls',
  'form-i-wizard': '/claims',
  'project-master': '/projects',
  'workflow-inbox': '/workflows',
  'possession': '/possession',
  'admin-settings': '/admin/settings',
  'admin-audit': '/admin/audit-logs',
  'admin-users': '/admin/users',
  'admin-roles': '/admin/roles',
  'admin-master': '/admin/master-data',
  'admin-localization': '/admin/localization',
}

export function EnterpriseShell({ children }: { children?: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const t = useAppTranslation('common')
  const tRoles = useAppTranslation()
  const router = useRouter()
  const pathname = usePathname()

  React.useEffect(() => {
    if (!isLoading && !user && pathname !== '/') {
      router.replace('/')
    }
  }, [user, isLoading, pathname, router])

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
          <p className="text-sm text-muted-foreground">{t('shell.loading')}</p>
        </div>
      </div>
    )
  }

  if (!user) {
    // If not on root, wait for the useEffect to redirect
    if (pathname !== '/') return null
    return <AuthView />
  }

  const getActiveState = (key: string) => {
    const expectedPath = ROUTE_MAP[key] || `/${key}`
    if (expectedPath === '/') return pathname === '/'
    return pathname.startsWith(expectedPath)
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (!(item.portals as readonly string[]).includes(user.tenant_id ?? 'public')) return false;
    // @ts-ignore
    if (item.permission && !user.roles.includes('Super Administrator') && !user.permissions?.includes(item.permission)) return false;
    return true;
  })
  const currentNav = NAV_ITEMS.find((n) => getActiveState(n.key))

  const handleNavClick = (key: string) => {
    const newPath = ROUTE_MAP[key] || `/${key}`
    setSidebarOpen(false)
    router.push(newPath)
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border/60 bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setSidebarOpen((s) => !s)} aria-label="Toggle sidebar">
          {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </Button>
        <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => router.push('/')}>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg overflow-hidden shrink-0">
            <img src="/logo.svg" alt="COALRR Logo" className="h-full w-full object-contain" />
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-bold leading-tight">COALRR</p>
            <p className="text-[10px] text-muted-foreground leading-tight">{user.tenant_id === 'ecl' ? 'ECL Internal Portal' : 'Public Citizen Portal'}</p>
          </div>
        </div>
        <Separator orientation="vertical" className="hidden h-6 sm:block" />
        <nav className="hidden items-center gap-1 md:flex">
          {visibleNav.slice(0, 5).map((item) => (
            <button key={item.key} onClick={() => handleNavClick(item.key)} className={cn('rounded-md px-2.5 py-1 text-xs font-medium transition', getActiveState(item.key) ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {t(`nav.${item.key}.label`)}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div
            className="hidden items-center gap-2 rounded-md border border-border/60 bg-card px-2.5 py-1 sm:flex cursor-pointer hover:bg-muted/60 transition-colors"
            onClick={() => router.push('/profile')}
            title="View profile"
          >
            <div className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold', user.tenant_id === 'ecl' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700')}>
              {(user.name || 'user').split(' ').map((n: string) => n[0]).join('').slice(0, 2)}
            </div>
            <div className="text-left">
              <p className="text-xs font-medium leading-tight">{user.name || 'user'}</p>
              <p className="text-[10px] text-muted-foreground leading-tight">{user.roles?.[0] ? tRoles(`roles.${user.roles[0]}`, user.roles[0].split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')) : 'User'}{user.designation ? ` · ${user.designation}` : ''}</p>
            </div>
          </div>
          <LanguageSwitcher />
          <NotificationCenter user_id={user.id} />
          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => {
            fetch('/api/auth/logout', { method: 'POST' }).then(() => {
              window.location.href = '/'
            })
          }} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        <aside className={cn('fixed inset-y-14 left-0 z-20 w-64 transform border-r border-border/60 bg-card transition-transform lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] flex flex-col', sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
          <SidebarHeader className="border-b border-border/40 shrink-0 px-5 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{user.tenant_id === 'ecl' ? 'ECL Modules' : 'Citizen Portal'}</p>
          </SidebarHeader>
          <SidebarContent className="sidebar-scroll flex-1 overflow-y-auto px-3 py-2">
            <nav className="flex flex-col gap-1">
            {visibleNav.map((item, index) => {
              const Icon = ICONS[item.icon] ?? LayoutDashboard
              const active = getActiveState(item.key)
              const moduleLabel = CANONICAL_MODULE[item.key] ?? item.module ?? 'Core'
              const isFirstAdmin = moduleLabel === 'Admin' && (index === 0 || (CANONICAL_MODULE[visibleNav[index - 1].key] ?? visibleNav[index - 1].module ?? 'Core') !== 'Admin')

              return (
                <React.Fragment key={item.key}>
                  {isFirstAdmin && (
                    <div className="mt-4 mb-2 px-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Administration</p>
                    </div>
                  )}
                  <button onClick={() => handleNavClick(item.key)} className={cn('group flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition', active ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'text-foreground hover:bg-muted')}>
                    <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', active ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium">{t(`nav.${item.key}.label`)}</span>
                        {moduleLabel !== 'Admin' && <Badge variant="outline" className="h-3.5 px-1 text-[9px] font-mono">{moduleLabel}</Badge>}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{t(`nav.${item.key}.desc`)}</p>
                    </div>
                    {active && <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />}
                  </button>
                </React.Fragment>
              )
            })}
            <Separator className="my-2" />
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Architecture</p>
              <ul className="mt-1.5 space-y-1 text-[11px] text-muted-foreground">
                <li>• Math Engine (decimal.js)</li>
                <li>• Workflow Engine (FSM)</li>
                <li>• Docx Engine (registry)</li>
                <li>• Immutable Form-D Ledger</li>
              </ul>
            </div>
            {user.tenant_id === 'ecl' && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20 shrink-0">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300"><Building2 className="h-3 w-3" /> {user.scope?.mineCd || user.scope?.areaCd || 'ECL'}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Logged in as <span className="font-medium text-foreground">{user.roles?.[0] ? tRoles(`roles.${user.roles[0]}`, user.roles[0].split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')) : 'User'}</span></p>
              </div>
            )}
            </nav>
          </SidebarContent>
          <SidebarFooter className="border-t border-border/40 p-3 shrink-0">
            <p className="text-center text-xs text-muted-foreground font-medium">
              {t('shell.version', 'Version')} {packageJson.version}
            </p>
          </SidebarFooter>
        </aside>
        {sidebarOpen && <div className="fixed inset-0 z-10 bg-black/30 lg:hidden" onClick={() => setSidebarOpen(false)} />}
        <main className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {children}
          </div>
        </main>
      </div>
      <footer className="mt-auto border-t border-border/60 bg-card px-4 py-3 text-center text-[11px] text-muted-foreground">
        <p><span className="font-semibold text-foreground">COALRR</span> — Coal Land Acquisition, Rehabilitation &amp; Resettlement Platform · Next.js 16 + TypeScript + Prisma + decimal.js</p>
      </footer>
    </div>
  )
}
