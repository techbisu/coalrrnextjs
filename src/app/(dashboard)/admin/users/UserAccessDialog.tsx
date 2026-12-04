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
import { Label } from '@/shared/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Loader2, KeyRound, ShieldCheck, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface Role {
  id?: string
  role_id?: string
  name: string
  display_name: string | null
  description: string | null
  is_system: boolean
}

interface Permission {
  id?: string
  permission_id?: string
  name: string
  display_name: string | null
  module: string | null
  group: string | null
}

const getRoleId = (r: Role): string => r.role_id || r.id || r.name
const getPermId = (p: Permission): string => p.permission_id || p.id || p.name

interface UserAccessDialogProps {
  userId: string
  userName: string
  trigger?: React.ReactNode
  onSuccess?: () => void
}

export function UserAccessDialog({
  userId,
  userName,
  trigger,
  onSuccess,
}: UserAccessDialogProps) {
  const t = useAppTranslation('admin')
  const [open, setOpen] = React.useState(false)
  const [selectedRoles, setSelectedRoles] = React.useState<Set<string>>(new Set())
  const [selectedPerms, setSelectedPerms] = React.useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = React.useState('roles')

  // All roles
  const { data: allRoles = [], isLoading: loadingAllRoles } = useQuery<Role[]>({
    queryKey: ['all-roles'],
    queryFn: async () => {
      const r = await fetch('/api/authorization/roles')
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  // User's current roles
  const { data: userRoles = [], isLoading: loadingUserRoles } = useQuery<Role[]>({
    queryKey: ['user-roles', userId],
    queryFn: async () => {
      const r = await fetch(`/api/authorization/users/${userId}/roles`)
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  // All permissions
  const { data: allPermissions = [], isLoading: loadingAllPerms } = useQuery<Permission[]>({
    queryKey: ['all-permissions'],
    queryFn: async () => {
      const r = await fetch('/api/authorization/permissions')
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  // User's current direct permissions
  const { data: userPermissions = [], isLoading: loadingUserPerms } = useQuery<Permission[]>({
    queryKey: ['user-permissions', userId],
    queryFn: async () => {
      const r = await fetch(`/api/authorization/users/${userId}/permissions`)
      const json = await r.json()
      return Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
    },
    enabled: open,
  })

  const isLoadingRoles = loadingAllRoles || loadingUserRoles
  const isLoadingPerms = loadingAllPerms || loadingUserPerms

  // Seed selections once data is loaded
  React.useEffect(() => {
    if (open && !loadingUserRoles) {
      setSelectedRoles(new Set(userRoles.map(r => getRoleId(r)).filter(Boolean)))
    }
  }, [open, userRoles, loadingUserRoles])

  React.useEffect(() => {
    if (open && !loadingUserPerms) {
      setSelectedPerms(new Set(userPermissions.map(p => getPermId(p)).filter(Boolean)))
    }
  }, [open, userPermissions, loadingUserPerms])

  // Save roles
  const { mutate: saveRoles, isPending: savingRoles } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/authorization/users/${userId}/roles`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleIds: Array.from(selectedRoles) }),
      })
      const json = await res.json()
      if (!res.ok || json.error) throw new Error(json.error ?? 'Failed to save roles')
    },
    onSuccess: () => {
      toast.success(t('users.roles_updated', { name: userName }))
      onSuccess?.()
    },
    onError: (e: any) => toast.error(e.message),
  })

  // Save direct permissions
  const { mutate: savePerms, isPending: savingPerms } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/authorization/users/${userId}/permissions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissionIds: Array.from(selectedPerms) }),
      })
      const json = await res.json()
      if (!res.ok || json.error) throw new Error(json.error ?? 'Failed to save permissions')
    },
    onSuccess: () => {
      toast.success(t('users.permissions_updated', { name: userName }))
      onSuccess?.()
    },
    onError: (e: any) => toast.error(e.message),
  })

  // Group permissions by module
  const groupedPerms = React.useMemo(() => {
    const map: Record<string, Permission[]> = {}
    for (const p of allPermissions) {
      const key = p.module || 'General'
      if (!map[key]) map[key] = []
      map[key].push(p)
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [allPermissions])

  const toggleRole = (id: string) => setSelectedRoles(prev => {
    const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next
  })
  const togglePerm = (id: string) => setSelectedPerms(prev => {
    const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next
  })
  const toggleModulePerms = (perms: Permission[], checked: boolean) => setSelectedPerms(prev => {
    const next = new Set(prev)
    for (const p of perms) {
      const id = getPermId(p)
      if (id) {
        checked ? next.add(id) : next.delete(id)
      }
    }
    return next
  })

  const isSaving = savingRoles || savingPerms

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1">
            <ShieldAlert className="h-3.5 w-3.5" />
            {t('users.access')}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{t('users.access_manage', { name: userName })}</DialogTitle>
          <DialogDescription>{t('users.access_desc')}</DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-2 mb-3">
            <TabsTrigger value="roles" className="gap-2">
              <ShieldCheck className="h-4 w-4" />
              {t('users.tab_roles')}
              {selectedRoles.size > 0 && (
                <Badge variant="secondary" className="h-4 px-1 text-xs ">{selectedRoles.size}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="permissions" className="gap-2">
              <KeyRound className="h-4 w-4" />
              {t('users.tab_permissions')}
              {selectedPerms.size > 0 && (
                <Badge variant="secondary" className="h-4 px-1 text-xs ">{selectedPerms.size}</Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {/* ROLES TAB */}
          <TabsContent value="roles" className="flex-1 overflow-y-auto space-y-1 pr-1 mt-0">
            {isLoadingRoles ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="rounded-lg border divide-y">
                {allRoles.map((role, idx) => {
                  const roleId = getRoleId(role) || `role-${idx}`
                  return (
                    <Label key={roleId} className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors">
                      <Checkbox
                        checked={selectedRoles.has(roleId)}
                        onCheckedChange={() => toggleRole(roleId)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold">{role.display_name || role.name}</p>
                          {role.is_system && (
                            <Badge variant="outline" className="text-xs h-4 px-1">
                              {t('users.system')}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs font-mono text-muted-foreground">{role.name}</p>
                      </div>
                    </Label>
                  )
                })}
                {allRoles.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    {t('users.no_roles')}
                  </p>
                )}
              </div>
            )}
          </TabsContent>

          {/* DIRECT PERMISSIONS TAB */}
          <TabsContent value="permissions" className="flex-1 overflow-y-auto space-y-3 pr-1 mt-0">
            {isLoadingPerms ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              groupedPerms.map(([module, perms]) => {
                const allChecked = perms.every(p => selectedPerms.has(getPermId(p)))
                const someChecked = perms.some(p => selectedPerms.has(getPermId(p)))
                return (
                  <div key={module} className="rounded-lg border">
                    <div className="flex items-center gap-3 px-4 py-2.5 bg-muted/40 rounded-t-lg border-b">
                      <Checkbox
                        checked={allChecked}
                        onCheckedChange={(v) => toggleModulePerms(perms, !!v)}
                        className={cn(!allChecked && someChecked && 'opacity-60')}
                      />
                      <span className="text-sm font-semibold">{module}</span>
                      <Badge variant="outline" className="ml-auto text-xs h-5">
                        {perms.filter(p => selectedPerms.has(getPermId(p))).length}/{perms.length}
                      </Badge>
                    </div>
                    <div className="divide-y">
                      {perms.map((p, idx) => {
                        const permId = getPermId(p) || `perm-${idx}`
                        return (
                          <Label key={`${module || 'general'}-${permId}`} className="flex items-start gap-3 px-4 py-2 cursor-pointer hover:bg-muted/30 transition-colors">
                            <Checkbox
                              checked={selectedPerms.has(permId)}
                              onCheckedChange={() => togglePerm(permId)}
                              className="mt-0.5"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-mono leading-none">{p.name}</p>
                              {p.display_name && (
                                <p className="text-xs text-muted-foreground mt-0.5">{p.display_name}</p>
                              )}
                            </div>
                          </Label>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="gap-2 border-t pt-4">
          {activeTab === 'roles' ? (
            <>
              <span className="text-xs text-muted-foreground mr-auto">
                {selectedRoles.size} {t('users.role_selected', { count: selectedRoles.size })}
              </span>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={isSaving}>
                {t('common.cancel')}
              </Button>
              <Button onClick={() => saveRoles()} disabled={isSaving || isLoadingRoles}>
                {savingRoles ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('users.saving')}
                  </>
                ) : (
                  t('users.save_roles')
                )}
              </Button>
            </>
          ) : (
            <>
              <span className="text-xs text-muted-foreground mr-auto">
                {selectedPerms.size} {t('users.permission_selected', { count: selectedPerms.size })}
              </span>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={isSaving}>
                {t('common.cancel')}
              </Button>
              <Button onClick={() => savePerms()} disabled={isSaving || isLoadingPerms}>
                {savingPerms ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('users.saving')}
                  </>
                ) : (
                  t('users.save_permissions')
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
