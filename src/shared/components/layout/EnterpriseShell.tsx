'use client'

import * as React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import {
  LayoutDashboard, Map, FileText, Calculator, Lock, Users,
  Inbox, ClipboardList, Home, UserPlus, Briefcase, UserCheck, Menu, X, ChevronRight, Building2, LogOut, Settings, Database, ShieldCheck, Globe, MapPin, CreditCard, ChevronDown, UserRound
} from 'lucide-react'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { isPrivileged } from '@/core/authorization/privilege'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { Can } from '@/core/authorization/components/Can'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useTheme } from 'next-themes'
import { Moon, Sun } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { useIsMobile } from '@/shared/hooks/use-mobile'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/shared/components/ui/dropdown-menu'
// Lightweight local sidebar primitives — decoupled from the unused 726-line
// ui/sidebar.tsx provider suite (dead dependency).
function SidebarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="sidebar-header" className={cn('flex flex-col', className)} {...props} />
}

function SidebarContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="sidebar-content" className={cn('flex flex-col', className)} {...props} />
}

function SidebarFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="sidebar-footer" className={cn('flex flex-col', className)} {...props} />
}
import packageJson from '../../../../package.json'
import { cn } from '@/lib/utils'

import { LanguageSwitcher } from '@/localization/components/LanguageSwitcher'
import { NotificationCenter } from '@/shared/components/notifications/NotificationCenter'
import { AuthView } from '@/shared/components/coalrr/views/AuthView'
import { UserScopeBadge } from '@/shared/components/coalrr/UserScopeBadge'
import { NAV_ITEMS, NAV_GROUPS, type NavItem } from '@/lib/constants/navigation'

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, Map, FileText, Calculator, Lock, Users, Inbox, ClipboardList,
  Home, UserPlus, Briefcase, UserCheck, Settings, ShieldCheck, Database, Globe, MapPin, CreditCard
}

export const ROUTE_MAP: Record<string, string> = {
  'dashboard': '/',
  'workflow-inbox': '/workflows',
  'project-master': '/projects',
  'acquisition': '/proposals',
  'land-purchase-tally': '/land-purchase-tally',
  'form-i-wizard': '/claims',
  'payroll-builder': '/payrolls',
  'possession': '/possession',
  'paf-census': '/paf-census',
  'rnr-asset': '/rnr-asset',
  'disbursement': '/disbursement',
  'payment-ledger': '/payment-ledger',
  'nomination': '/nomination',
  'employment': '/employment',
  'resettlement-colony': '/resettlement-colony',
  'admin-settings': '/admin/settings',
  'admin-audit': '/admin/audit-logs',
  'admin-users': '/admin/users',
  'admin-roles': '/admin/roles',
  'admin-master': '/admin/master-data',
  'admin-localization': '/admin/localization',
}

// ── Sidebar visibility preference (localStorage, hydration-safe) ────────────
// useSyncExternalStore: the server snapshot always reports the sidebar visible
// (matching SSR markup); the client snapshot reads localStorage, so React
// re-renders with the stored value after hydration — no effect, no mismatch.
const SIDEBAR_PREF_KEY = 'coalrr.sidebar_hidden'
const SIDEBAR_PREF_EVENT = 'coalrr:sidebar-pref'

function subscribeSidebarPref(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(SIDEBAR_PREF_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(SIDEBAR_PREF_EVENT, onChange)
  }
}

function getSidebarHiddenSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_PREF_KEY) === '1'
  } catch {
    return false
  }
}

function getServerSidebarSnapshot(): boolean {
  return false
}

function setSidebarHidden(hidden: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_PREF_KEY, hidden ? '1' : '0')
  } catch {
    // Private mode — preference simply won't persist this session.
  }
  window.dispatchEvent(new Event(SIDEBAR_PREF_EVENT))
}

export function EnterpriseShell({ children }: { children?: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  const isMobile = useIsMobile(1024)
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const sidebarHidden = React.useSyncExternalStore(
    subscribeSidebarPref,
    getSidebarHiddenSnapshot,
    getServerSidebarSnapshot
  )
  const router = useRouter()
  const pathname = usePathname()
  // Menubar roving tabindex: which section trigger is the tab stop. null =
  // "follow the active section". Reset on route change via the official
  // adjust-state-during-render pattern (no setState-in-effect).
  const [menubarFocus, setMenubarFocus] = React.useState<number | null>(null)
  const [prevPathname, setPrevPathname] = React.useState(pathname)
  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    setMenubarFocus(null)
    setSidebarOpen(false)
  }
  const menubarNavRef = React.useRef<HTMLElement | null>(null)
  const t = useAppTranslation('common')
  const tRoles = useAppTranslation()
  const { resolvedTheme, setTheme } = useTheme()

  // Close mobile drawer on route change
  React.useEffect(() => {
    setSidebarOpen(false)
  }, [pathname])

  // Close mobile drawer on Escape key press
  React.useEffect(() => {
    if (!sidebarOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sidebarOpen])

  // Reset drawer state when viewport expands to desktop
  React.useEffect(() => {
    if (!isMobile) {
      setSidebarOpen(false)
    }
  }, [isMobile])

  // Prevent background scroll when mobile drawer is open
  React.useEffect(() => {
    if (sidebarOpen && isMobile) {
      const originalOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = originalOverflow
      }
    }
  }, [sidebarOpen, isMobile])

  React.useEffect(() => {
    if (!isLoading && !user && pathname !== '/') {
      router.replace('/')
    }
  }, [user, isLoading, pathname, router])

  // Auto-scroll the active menubar section into view on route change. Reads
  // the rendered data-section-active markers (DOM, not state) so it stays
  // above the early returns without depending on user-derived arrays.
  React.useEffect(() => {
    if (!sidebarHidden) return
    const nav = menubarNavRef.current
    if (!nav) return
    const triggers = Array.from(nav.querySelectorAll<HTMLButtonElement>('[data-menubar-trigger]'))
    const active = triggers.find((el) => el.getAttribute('data-section-active') === 'true')
    if (!active) return
    const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
    active.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' })
  }, [pathname, sidebarHidden])

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-warning border-t-transparent" />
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
    // Privilege = wildcard permission (exact predicate shared with the server).
    if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false;
    return true;
  })

  const overviewItems = visibleNav.filter((item) => item.section === 'overview')
  const moduleItems = visibleNav.filter((item) => item.section === 'modules')
  const adminItems = visibleNav.filter((item) => item.section === 'admin')

  const handleNavClick = (key: string) => {
    const newPath = ROUTE_MAP[key] || `/${key}`
    setSidebarOpen(false)
    router.push(newPath)
  }

  const roleLabel = user.roles?.[0]
    ? tRoles(`roles.${user.roles[0]}`, user.roles[0].split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))
    : 'User'
  const initials = (user.name || 'user').split(' ').map((n: string) => n[0]).join('').slice(0, 2)

  const handleSignOut = () => {
    fetch('/api/auth/logout', { method: 'POST' }).then(() => {
      window.location.href = '/'
    })
  }

  const renderNavItem = (item: NavItem) => {
    const Icon = ICONS[item.icon] ?? LayoutDashboard
    const active = getActiveState(item.key)
    const showModuleBadge = item.section === 'modules' && item.module

    return (
      <button
        key={item.key}
        onClick={() => handleNavClick(item.key)}
        className={cn(
          'group flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-all',
          active
            ? 'bg-brand-soft text-brand-soft-foreground shadow-xs'
            : 'text-foreground hover:bg-muted/70 hover:text-foreground'
        )}
      >
        <Icon
          className={cn(
            'mt-0.5 h-4 w-4 shrink-0 transition-colors',
            active ? 'text-brand-foreground-strong' : 'text-muted-foreground group-hover:text-foreground'
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium leading-snug">
              {t(`nav.${item.key}.label`, item.label)}
            </span>
            {showModuleBadge && (
              <Badge
                variant="outline"
                className="h-4 px-1.5 text-[10px] font-mono font-semibold tracking-wider bg-muted/40 border-border/70 text-foreground"
              >
                {item.module}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
            {t(`nav.${item.key}.desc`, item.description)}
          </p>
        </div>
        {active && (
          <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-brand-foreground-strong" />
        )}
      </button>
    )
  }

  // Compact menu items for the horizontal menubar dropdowns (sidebar hidden).
  const renderMenuNavItem = (item: NavItem) => {
    const Icon = ICONS[item.icon] ?? LayoutDashboard
    const active = getActiveState(item.key)

    return (
      <DropdownMenuItem
        key={item.key}
        onSelect={() => handleNavClick(item.key)}
        className={cn(
          'flex cursor-pointer items-center gap-2.5 py-2',
          active && 'bg-brand-soft text-brand-soft-foreground focus:bg-brand-soft focus:text-brand-soft-foreground'
        )}
      >
        <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-brand-foreground-strong' : 'text-muted-foreground')} />
        <span className="flex-1 text-sm font-medium">{t(`nav.${item.key}.label`, item.label)}</span>
        {item.section === 'modules' && item.module && (
          <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-mono font-semibold tracking-wider">
            {item.module}
          </Badge>
        )}
        {active && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-brand-foreground-strong" />}
      </DropdownMenuItem>
    )
  }

  // Menubar entries (rendered when the sidebar is hidden): domain groups from
  // NAV_GROUPS (derived from NAV_ITEMS — filtered by permission below), plus
  // Overview/Administration as plain groups. Modules may appear in several
  // domains by design; dropdowns keep the strip compact.
  // Plain object, not `new Map()` — the lucide `Map` icon import shadows the
  // global Map constructor inside this component. No useMemo: this block sits
  // after the component's early returns (hooks would be conditional there).
  const itemsByKey: Record<string, NavItem> = {}
  for (const item of visibleNav) itemsByKey[item.key] = item
  const GROUP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
    'land-acquisition': Map,
    'citizen-census': Users,
    'possession-payment': MapPin,
    'compensation-rr': Calculator,
    employment: Briefcase,
  }
  type MenubarEntry =
    | { type: 'menu'; key: string; label: string; items: NavItem[]; Icon: React.ComponentType<{ className?: string }> }
    | { type: 'link'; item: NavItem }
  const menubarEntries: MenubarEntry[] = [
    ...(overviewItems.length > 0 ? [{ type: 'menu' as const, key: 'overview', label: 'Overview', items: overviewItems, Icon: LayoutDashboard }] : []),
    ...NAV_GROUPS.map((group) => {
      const items = group.viewKeys
        .map((key) => itemsByKey[key])
        .filter((item): item is NavItem => Boolean(item))
      return { type: 'menu' as const, key: group.key, label: group.label, items, Icon: GROUP_ICONS[group.key] ?? Map }
    }).filter((entry) => entry.items.length > 0),
    ...(adminItems.length > 0 ? [{ type: 'menu' as const, key: 'admin', label: 'Administration', items: adminItems, Icon: Settings }] : []),
  ]
  const isEntryActive = (entry: MenubarEntry) =>
    entry.type === 'menu' ? entry.items.some((item) => getActiveState(item.key)) : getActiveState(entry.item.key)

  const toggleSidebar = () => {
    if (isMobile && !sidebarHidden) {
      setSidebarOpen((v) => !v)
      return
    }
    if (sidebarHidden) {
      // Reveal: clear the preference; the drawer state stays closed on desktop, opens on mobile.
      setSidebarHidden(false)
      if (isMobile) {
        setSidebarOpen(true)
      }
    } else {
      setSidebarOpen(false)
      setSidebarHidden(true)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-foreground focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/60 bg-background/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
          onClick={toggleSidebar}
          aria-label={t('shell.toggle_sidebar', 'Toggle sidebar')}
          title={t('shell.toggle_sidebar', 'Toggle sidebar')}
          aria-expanded={isMobile ? sidebarOpen : !sidebarHidden}
        >
          {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </Button>
        <Link
          href="/"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-2.5 rounded-md focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg overflow-hidden shrink-0">
            <Image src="/logo.svg" alt="COALRR Logo" width={32} height={32} priority unoptimized className="h-full w-full object-contain" />
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-bold leading-tight">COALRR</p>
            <p className="text-xs text-muted-foreground leading-tight">ECL Internal Portal</p>
          </div>
        </Link>
        {user.scope_details && (
          <>
            <div className="hidden sm:flex items-center ml-1 sm:ml-2 pl-2 sm:pl-3 border-l border-border/60">
              <UserScopeBadge scope={user.scope_details} user={user} />
            </div>
            <div className="flex sm:hidden items-center ml-1 max-w-[140px]">
              <UserScopeBadge scope={user.scope_details} user={user} className="truncate px-1.5 py-0.5 text-[11px]" />
            </div>
          </>
        )}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <LanguageSwitcher compact />
          <div className="hidden md:block">
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 sm:h-9 sm:w-9"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label={t('theme.toggle', 'Toggle dark mode')}
            title={t('theme.toggle', 'Toggle dark mode')}
          >
            <Sun className="h-4 w-4 hidden dark:block" />
            <Moon className="h-4 w-4 block dark:hidden" />
          </Button>
          </div>
          <NotificationCenter user_id={user.id} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-1.5 rounded-md border border-border/60 bg-card py-1 pl-1 pr-1.5 min-h-11 sm:min-h-9 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                aria-label={t('shell.account_menu', 'Account menu')}
                title={t('shell.profile', 'Profile')}
              >
                <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold', user.tenant_id === 'ecl' ? 'bg-brand-soft text-brand-soft-foreground' : 'bg-success-soft text-success-soft-foreground')}>
                  {initials}
                </span>
                <span className="hidden max-w-[140px] text-left md:block">
                  <span className="block truncate text-xs font-medium leading-tight">{user.name || 'user'}</span>
                  <span className="block truncate text-xs leading-tight text-muted-foreground">{roleLabel}</span>
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground md:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <p className="text-sm font-semibold">{user.name || 'user'}</p>
                <p className="text-xs text-muted-foreground">
                  {roleLabel}{user.designation ? ` · ${user.designation}` : ''}
                </p>
                {user.tenant_id === 'ecl' && (
                  <div className="mt-2.5 pt-2 border-t border-border/50">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                      Operational Scope
                    </p>
                    <UserScopeBadge scope={user.scope_details} user={user} compact />
                  </div>
                )}
              </DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                className="cursor-pointer gap-2 md:hidden"
              >
                <Sun className="h-4 w-4 text-muted-foreground hidden dark:block" />
                <Moon className="h-4 w-4 text-muted-foreground block dark:hidden" />
                {t('theme.toggle', 'Toggle dark mode')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => router.push('/profile')}
                className="cursor-pointer gap-2"
              >
                <UserRound className="h-4 w-4 text-muted-foreground" />
                {t('shell.profile', 'Profile')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={handleSignOut}
                className="cursor-pointer gap-2 text-destructive focus:text-destructive"
              >
                <LogOut className="h-4 w-4" />
                {t('shell.sign_out', 'Sign out')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Horizontal menu bar — appears when the sidebar is hidden, so every
          section stays one click away and pages render fullwidth. */}
      {sidebarHidden && (
        <div
          className={cn(
            'sticky top-14 z-20 border-b border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80',
            'animate-in fade-in slide-in-from-top-2 duration-200'
          )}
        >
          <nav
            aria-label="Primary"
            ref={menubarNavRef}
            onBlur={(e) => {
              // Leaving the menubar entirely returns the tab stop to the
              // active section (roving tabindex reverts to follow-mode).
              if (menubarNavRef.current && !menubarNavRef.current.contains(e.relatedTarget as Node)) {
                setMenubarFocus(null)
              }
            }}
            className="sidebar-scroll flex h-12 items-center gap-1 overflow-x-auto px-3 sm:px-4 xl:h-11 snap-x snap-proximity [scroll-padding-inline:1rem] [-webkit-overflow-scrolling:touch]"
          >
            {(() => {
              const activeEntryIndex = menubarEntries.findIndex(isEntryActive)
              const focusIndex = Math.min(
                menubarFocus ?? (activeEntryIndex === -1 ? 0 : activeEntryIndex),
                menubarEntries.length - 1
              )
              const onMenubarKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
                const last = menubarEntries.length - 1
                let next: number
                switch (e.key) {
                  case 'ArrowRight': next = index === last ? 0 : index + 1; break
                  case 'ArrowLeft': next = index === 0 ? last : index - 1; break
                  case 'Home': next = 0; break
                  case 'End': next = last; break
                  default: return
                }
                e.preventDefault()
                setMenubarFocus(next)
                menubarNavRef.current
                  ?.querySelectorAll<HTMLButtonElement>('[data-menubar-trigger]')
                  [next]?.focus()
              }
              return menubarEntries.map((entry, index) => {
                const entryActive = isEntryActive(entry)
                if (entry.type === 'menu') {
                  return (
                    <DropdownMenu key={entry.key}>
                      <DropdownMenuTrigger asChild>
                        <button
                          tabIndex={index === focusIndex ? 0 : -1}
                          data-menubar-trigger
                          data-section-active={entryActive}
                          onKeyDown={onMenubarKeyDown(index)}
                          aria-label={t(`nav.${entry.key}`, entry.label)}
                          title={t(`nav.${entry.key}`, entry.label)}
                          className={cn(
                            'flex h-11 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:h-8',
                            entryActive
                              ? 'bg-brand-soft text-brand-soft-foreground'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          <entry.Icon className="h-4 w-4 shrink-0" />
                          <span className="hidden max-w-[7.5rem] truncate min-[420px]:inline xl:max-w-none">{t(`nav.${entry.key}`, entry.label)}</span>
                          <ChevronDown className="hidden h-3 w-3 opacity-60 min-[420px]:block" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="max-h-[min(24rem,60vh)] w-64 overflow-y-auto">
                        {entry.items.map(renderMenuNavItem)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )
                }
                const item = entry.item
                const Icon = ICONS[item.icon] ?? LayoutDashboard
                return (
                  <button
                    key={item.key}
                    tabIndex={index === focusIndex ? 0 : -1}
                    data-menubar-trigger
                    data-section-active={entryActive}
                    onKeyDown={onMenubarKeyDown(index)}
                    onClick={() => handleNavClick(item.key)}
                    title={t(`nav.${item.key}.desc`, item.description)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      entryActive
                        ? 'border-brand/40 bg-brand-soft text-brand-soft-foreground'
                        : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <Icon className={cn('h-3.5 w-3.5 shrink-0', entryActive && 'text-brand-foreground-strong')} />
                    <span className="max-w-[9rem] truncate">{t(`nav.${item.key}.label`, item.label)}</span>
                    {item.module && (
                      <Badge
                        variant="outline"
                        className={cn(
                          'h-4 px-1.5 text-[10px] font-mono font-semibold tracking-wider',
                          entryActive ? 'border-brand/50 text-brand-soft-foreground' : 'border-border/70 text-muted-foreground'
                        )}
                      >
                        {item.module}
                      </Badge>
                    )}
                  </button>
                )
              })
            })()}
          </nav>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 xl:hidden left-0 w-8 bg-gradient-to-r from-background to-transparent" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 xl:hidden right-0 w-8 bg-gradient-to-l from-background to-transparent" />
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {!sidebarHidden && (
          <aside
            aria-label={t('shell.navigation', 'Main navigation')}
            className={cn('fixed inset-y-14 left-0 z-20 w-64 transform border-r border-border/60 bg-card transition-transform lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] flex flex-col', sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}
          >
            <SidebarHeader className="border-b border-border/40 shrink-0 px-4 py-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  ECL Modules
                </p>
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                  Internal
                </Badge>
              </div>
            </SidebarHeader>

            <SidebarContent className="sidebar-scroll flex-1 overflow-y-auto px-3 py-2">
              <nav className="flex flex-col gap-3">
                {/* Quick Access / Overview */}
                {overviewItems.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <div className="px-2 pt-1 pb-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                        {t('nav.overview', 'Overview')}
                      </p>
                    </div>
                    {overviewItems.map(renderNavItem)}
                  </div>
                )}

                {/* Sequential Lifecycle Modules (M01 – M10) */}
                {moduleItems.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between px-2 pt-2 pb-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                        {t('nav.lifecycle', 'Lifecycle Modules')}
                      </p>
                      <span className="text-[10px] font-mono text-muted-foreground/60">M01–M10</span>
                    </div>
                    {moduleItems.map(renderNavItem)}
                  </div>
                )}

                {/* Administration */}
                {adminItems.length > 0 && (
                  <Can permission="*">
                    <div className="flex flex-col gap-1">
                      <div className="px-2 pt-2 pb-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                          {t('nav.administration', 'Administration')}
                        </p>
                      </div>
                      {adminItems.map(renderNavItem)}
                    </div>
                  </Can>
                )}

                {/* ECL Scope Card */}
                {user.tenant_id === 'ecl' && (
                  <div className="mt-2 rounded-lg border border-brand-soft-ring bg-brand-soft p-3 shrink-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-soft-foreground">
                      <Building2 className="h-3 w-3" /> {user.scope?.mineCd || user.scope?.areaCd || 'ECL'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Logged in as{' '}
                      <span className="font-medium text-foreground">
                        {roleLabel}
                      </span>
                    </p>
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
        )}
        {sidebarOpen && !sidebarHidden && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-10 bg-black/30 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-x-clip p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:p-6 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:p-8">
          <div className={cn('mx-auto', sidebarHidden ? 'max-w-none' : 'max-w-7xl')}>
            {children}
          </div>
        </main>
      </div>
      <footer className="mt-auto border-t border-border/60 bg-card px-4 py-3 text-center text-xs text-muted-foreground">
        <p><span className="font-semibold text-foreground">COALRR</span> — Coal Land Acquisition, Rehabilitation & Resettlement Platform</p>
      </footer>
    </div>
  )
}
