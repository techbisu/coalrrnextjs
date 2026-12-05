'use client'

import * as React from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Badge } from '@/shared/components/ui/badge'
import { Loader2, ShieldCheck, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface Permission {
  id?: string
  permission_id?: string
  name: string
  display_name: string | null
  module: string | null
  group: string | null
  description: string | null
}

const getPermId = (p: Permission): string => p.permission_id || p.id || p.name

interface RolePermissionsDialogProps {
  roleId: string
  roleName: string
  trigger?: React.ReactNode
  onSuccess?: () => void
}

export function RolePermissionsDialog({
  roleId,
  roleName,
  trigger,
  onSuccess,
}: RolePermissionsDialogProps) {
  const t = useAppTranslation('admin')
  const [open, setOpen] = React.useState(false)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = React.useState<string>('all')
  const [searchQuery, setSearchQuery] = React.useState<string>('')
  const [debouncedQuery, setDebouncedQuery] = React.useState<string>('')

  // Debounce search query to prevent excessive re-renders
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Fetch all permissions
  const { data: allPermissions = [], isLoading: loadingAll } = useQuery<Permission[]>({
    queryKey: ['all-permissions'],
    queryFn: async () => {
      const r = await fetch('/api/authorization/permissions')
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  // Fetch current role permissions
  const { data: rolePermissions = [], isLoading: loadingRole } = useQuery<Permission[]>({
    queryKey: ['role-permissions', roleId],
    queryFn: async () => {
      const r = await fetch(`/api/authorization/roles/${roleId}/permissions`)
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  // Pre-select current permissions once loaded
  React.useEffect(() => {
    if (open && rolePermissions.length >= 0 && !loadingRole) {
      setSelected(new Set(rolePermissions.map(p => getPermId(p)).filter(Boolean)))
    }
  }, [open, rolePermissions, loadingRole])

  // Group permissions by module
  const grouped = React.useMemo(() => {
    const map: Record<string, Permission[]> = {}
    for (const p of allPermissions) {
      const key = p.module || 'General'
      if (!map[key]) map[key] = []
      map[key].push(p)
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [allPermissions])

  // Get unique module names for tabs
  const tabModules = React.useMemo(() => {
    const modules = new Set<string>()
    for (const p of allPermissions) {
      modules.add(p.module || 'General')
    }
    return Array.from(modules).sort()
  }, [allPermissions])

  const togglePermission = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const toggleModule = (perms: Permission[], checked: boolean) => {
    setSelected(prev => {
      const next = new Set(prev)
      for (const p of perms) {
        const id = getPermId(p)
        if (id) {
          checked ? next.add(id) : next.delete(id)
        }
      }
      return next
    })
  }

  const { mutate: save, isPending: saving } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/authorization/roles/${roleId}/permissions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissionIds: Array.from(selected) }),
      })
      const json = await res.json()
      if (!res.ok || json.error) throw new Error(json.error ?? 'Failed to save')
    },
    onSuccess: () => {
      toast.success(`Permissions updated for ${roleName}`)
      setOpen(false)
      onSuccess?.()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const isLoading = loadingAll || loadingRole

  // Compute filtered permissions based on active tab and search
  // When a specific tab is active, search only within that module
  // When "all" tab is active, search across all modules
  const filteredPermissions = React.useMemo(() => {
    const query = debouncedQuery.toLowerCase()

    if (activeTab === 'all') {
      // Search across all modules
      if (!query) return grouped
      return grouped.map(([module, perms]) => {
        const matching = perms.filter(p =>
          (p.display_name || '').toLowerCase().includes(query) ||
          (p.name || '').toLowerCase().includes(query) ||
          (p.description || '').toLowerCase().includes(query)
        )
        return matching.length > 0 ? [module, matching] : null
      }).filter(Boolean) as [string, Permission[]][]
    }

    // Specific module tab - search only within that module
    const perms = grouped.find(([module]) => module === activeTab)?.[1] || []
    if (!query) return [[activeTab, perms]]
    const matching = perms.filter(p =>
      (p.display_name || '').toLowerCase().includes(query) ||
      (p.name || '').toLowerCase().includes(query) ||
      (p.description || '').toLowerCase().includes(query)
    )
    return matching.length > 0 ? [[activeTab, matching]] : []
  }, [grouped, debouncedQuery, activeTab])

  // Reset Select All state when switching tabs
  React.useEffect(() => {
    // When tab changes, we just need to make sure the UI reflects correct state
    // The selected Set is global, so no reset needed - but we do need to recompute
    // the "allChecked" state for the new tab
  }, [activeTab])

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v) }}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('roles.permissions_btn', 'Permissions')}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[700px] max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{t('roles.manage_permissions', 'Manage Permissions')} — {roleName}</DialogTitle>
          <DialogDescription>
            {t('roles.manage_permissions_desc', 'Select the permissions this role should have. Changes apply immediately on save.')}
          </DialogDescription>
        </DialogHeader>

        {/* Search Input */}
        <div className="px-4 py-2 border-b" role="search">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('roles.search_permissions', 'Search permissions...')}
              className="flex-1 rounded border px-3 py-2 text-sm outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSearchQuery('')}
                className="p-1 rounded-md"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Tabs Navigation */}
        <div className="flex flex-wrap gap-1 pb-3 border-b" role="tablist">
          <Button
            key="all"
            variant={activeTab === 'all' ? 'default' : 'outline'}
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => setActiveTab('all')}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('roles.all_modules', 'All Modules')}
          </Button>
          {tabModules.map((module) => (
            <Button
              key={module}
              variant={activeTab === module ? 'default' : 'outline'}
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => setActiveTab(module)}
            >
              {t(`modules.${module?.toLowerCase() || 'general'}`, module)}
              {activeTab === module && (
                <Badge variant="secondary" className="ml-1 text-xs h-4">
                  {grouped.find(([m]) => m === module)?.[1]?.length || 0}
                </Badge>
              )}
            </Button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto py-2 pr-1">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filteredPermissions.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              {t('roles.no_permissions_found', 'No permissions found')}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPermissions.map((entry) => {
                const [module, perms] = entry as [string, Permission[]]
                const allChecked = perms.length > 0 && perms.every(p => selected.has(getPermId(p)))
                const someChecked = perms.some(p => selected.has(getPermId(p)))
                return (
                  <div key={module} className="rounded-lg border">
                    {/* Module header with select-all */}
                    <div className="flex items-center gap-3 px-4 py-2 bg-muted/50 rounded-t-lg border-b">
                      <Checkbox
                        checked={allChecked}
                        onCheckedChange={(v) => toggleModule(perms, !!v)}
                        className={cn(!allChecked && someChecked && 'opacity-60')}
                      />
                      <span className="text-sm font-semibold capitalize">{module}</span>
                      <Badge variant="secondary" className="ml-auto text-xs h-5">
                        {perms.filter(p => selected.has(getPermId(p))).length}/{perms.length}
                      </Badge>
                    </div>
                    {/* Permissions grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-4">
                      {perms.map((p, idx) => {
                        const permId = getPermId(p) || `perm-${idx}`
                        return (
                          <label
                            key={`${module || 'general'}-${permId}`}
                            className="flex items-start gap-3 p-2 rounded-md cursor-pointer hover:bg-muted/50 transition-colors border border-transparent hover:border-border"
                          >
                            <Checkbox
                              checked={selected.has(permId)}
                              onCheckedChange={() => togglePermission(permId)}
                              className="mt-0.5"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium leading-none text-foreground">{p.display_name || p.name}</p>
                              <p className="text-xs font-mono text-muted-foreground mt-1 truncate">{p.name}</p>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 border-t pt-4 mt-auto">
          <span className="text-xs font-medium text-muted-foreground mr-auto mt-2">
            {selected.size} {t('roles.permissions_selected', 'permission(s) selected')}
          </span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button onClick={() => save()} disabled={saving || isLoading}>
            {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t('common.saving', 'Saving...')} </> : t('roles.save_permissions', 'Save Permissions')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}