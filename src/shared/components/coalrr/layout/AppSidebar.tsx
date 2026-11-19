'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { getCurrentUser } from '@/lib/auth'
import {
  LayoutDashboard,
  Map,
  FileText,
  Calculator,
  MapPin,
  Users,
  Home,
  CreditCard,
  UserPlus,
  Briefcase,
  Inbox,
  Settings,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/shared/components/ui/badge'

export interface AppSidebarNavItem {
  title: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  module?: string
  description?: string
  requiredPermission?: string
}

export const APP_SIDEBAR_MODULE_ITEMS: AppSidebarNavItem[] = [
  {
    title: 'Project Master & GIS',
    href: '/projects',
    icon: Map,
    module: 'M01',
    description: 'Locked baseline, statutory clearances, and GIS boundary',
    requiredPermission: 'project.view',
  },
  {
    title: 'Land Acquisition',
    href: '/proposals',
    icon: FileText,
    module: 'M02',
    description: 'Plot acquisition proposals, CL-1 checklists, and vetting',
    requiredPermission: 'acquisition.view',
  },
  {
    title: 'Claims Registry',
    href: '/claims',
    icon: FileText,
    module: 'M03',
    description: 'Landowner claim registry, inquiry records, and verification',
    requiredPermission: 'claim.view',
  },
  {
    title: 'Form-I Verification',
    href: '/claims/verification',
    icon: ShieldCheck,
    module: 'M03',
    description: 'Form-I submission audit, verification, and statutory inquiry gate',
    requiredPermission: 'claim.verify',
  },
  {
    title: 'Compensation Payroll',
    href: '/payrolls',
    icon: Calculator,
    module: 'M04',
    description: 'Live Math Engine preview and batch award calculation',
    requiredPermission: 'payroll.view',
  },
  {
    title: 'Physical Possession',
    href: '/possession',
    icon: MapPin,
    module: 'M05',
    description: 'Ground-truth handover, boundary survey, and Form-IV',
    requiredPermission: 'possession.view',
  },
  {
    title: 'PAF Census Register',
    href: '/paf-census',
    icon: Users,
    module: 'M06',
    description: 'Project Affected Families census, photo IDs, and baseline freeze',
    requiredPermission: 'paf.view',
  },
  {
    title: 'R&R Asset Proposal',
    href: '/rnr-asset',
    icon: Home,
    module: 'M07',
    description: 'Homestead, shifting, cattle shed, and subsistence grants',
    requiredPermission: 'rnr.view',
  },
  {
    title: 'Disbursement & Ledger',
    href: '/disbursement',
    icon: CreditCard,
    module: 'M08',
    description: 'Payment orders, RTGS execution, Form-D ledger & bank reconciliation',
    requiredPermission: 'disbursement.view',
  },
  {
    title: 'Nominee Package Deal',
    href: '/nomination',
    icon: UserPlus,
    module: 'M09',
    description: 'Form-A nomination and nominee pooling toward 2.00-acre quota',
    requiredPermission: 'nomination.view',
  },
  {
    title: 'Employment Verification',
    href: '/employment',
    icon: Briefcase,
    module: 'M10',
    description: '2.00-acre nominee pooling gate, Form-IX/X quota vetting',
    requiredPermission: 'employment.view',
  },
  {
    title: 'Resettlement Colony',
    href: '/resettlement-colony',
    icon: Home,
    module: 'M10',
    description: 'Township master planning, residential plot matrix, and displaced PAF pairing',
    requiredPermission: 'rnr.view',
  },
]

export function AppSidebar({ user }: { user?: any }) {
  const pathname = usePathname()

  return (
    <aside className="w-64 border-r border-border/60 bg-card p-3 flex flex-col gap-2">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Lifecycle Modules
      </div>
      <nav className="flex flex-col gap-1">
        {APP_SIDEBAR_MODULE_ITEMS.filter(item => !item.requiredPermission || (user && hasPermission(user, item.requiredPermission))).map((item) => {
          const Icon = item.icon
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/')

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'group flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-all text-xs',
                isActive
                  ? 'bg-brand-soft text-brand-soft-foreground shadow-xs font-semibold'
                  : 'text-foreground hover:bg-muted/70'
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate">{item.title}</span>
                  {item.module && (
                    <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
                      {item.module}
                    </Badge>
                  )}
                </div>
                {item.description && (
                  <p className="line-clamp-1 text-[10px] text-muted-foreground mt-0.5 font-normal">
                    {item.description}
                  </p>
                )}
              </div>
              {isActive && <ChevronRight className="h-3.5 w-3.5 mt-0.5 shrink-0" />}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
export default AppSidebar
