'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { SectionCard, DataTable, type Column } from '@/shared/components/coalrr'
import { ShieldCheck, Lock, Pencil, Trash2, Key } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { role, permission } from '@/lib/generated/prisma/browser'
import { RoleFormDialog } from './RoleFormDialog'
import { RolePermissionsDialog } from './RolePermissionsDialog'
import { PermissionFormDialog } from './PermissionFormDialog'
import { deleteRoleAction, deletePermissionAction } from '@/modules/admin/roles/presentation/actions'
import { toast } from 'sonner'
import { BackButton } from '@/shared/components/ui/back-button'

export function RolesPermissionsView({ 
  initialRoles, 
  initialPermissions 
}: { 
  initialRoles: role[]
  initialPermissions: permission[]
}) {
  const router = useRouter()
  const [activeTab, setActiveTab] = React.useState('roles')

  const handleMutationSuccess = () => {
    router.refresh()
  }

  const handleDeleteRole = async (id: string) => {
    if (!confirm('Are you sure you want to delete this role?')) return
    try {
      const result = await deleteRoleAction(id)
      if (result.error) throw new Error(result.error)
      toast.success('Role deleted')
      handleMutationSuccess()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const handleDeletePermission = async (id: string) => {
    if (!confirm('Are you sure you want to delete this permission?')) return
    try {
      const result = await deletePermissionAction(id)
      if (result.error) throw new Error(result.error)
      toast.success('Permission deleted')
      handleMutationSuccess()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const roleColumns: Column<role>[] = [
    { key: 'name', header: 'Role Name', sortable: true, render: (r) => <span className="font-bold">{r.name}</span> },
    { key: 'display_name', header: 'Display Name', sortable: true },
    { key: 'guard_name', header: 'Guard', sortable: true, render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.guard_name}</span> },
    { key: 'description', header: 'Description' },
    { key: 'is_system', header: 'System Role', render: (r) => <span className={r.is_system ? 'text-success font-medium' : 'text-destructive font-medium'}>{r.is_system ? 'Yes' : 'No'}</span> },
    { key: 'entry_ts', header: 'Created', render: (r) => <span>{new Date(r.entry_ts).toLocaleDateString()}</span> },
    {
      key: '__actions' as any,
      header: 'Actions',
      render: (row: any) => (
        <div className="flex items-center gap-2">
          <RoleFormDialog
            mode="edit"
            initialData={row}
            onSuccess={handleMutationSuccess}
            trigger={
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1">
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            }
          />
          <RolePermissionsDialog
            roleId={(row as any).role_id || row.id || (row as any).name || ''}
            roleName={row.display_name || row.name || ''}
            onSuccess={handleMutationSuccess}
          />
          {!row.is_system && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-destructive hover:text-destructive hover:bg-destructive-soft" onClick={() => handleDeleteRole((row as any).role_id || row.id)}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ]

  const permissionColumns: Column<permission>[] = [
    { key: 'name', header: 'Permission Key', sortable: true, render: (r) => <span className="font-mono text-sm font-semibold">{r.name}</span> },
    { key: 'display_name', header: 'Display Name', sortable: true },
    { key: 'module', header: 'Module', sortable: true, render: (r) => <Badge variant="outline">{r.module || 'System'}</Badge> },
    { key: 'group', header: 'Group', sortable: true },
    { key: 'description', header: 'Description' },
    {
      key: '__actions' as any,
      header: 'Actions',
      render: (row: any) => (
        <div className="flex items-center gap-2">
          <PermissionFormDialog
            mode="edit"
            initialData={row}
            onSuccess={handleMutationSuccess}
            trigger={
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1">
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            }
          />
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-destructive hover:text-destructive hover:bg-destructive-soft" onClick={() => handleDeletePermission((row as any).permission_id || row.id)}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      ),
    },
  ]

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-start gap-2">
          <BackButton iconOnly />
          <div>
            <h2 className="text-xl font-bold tracking-tight">Roles & Permissions</h2>
            <p className="text-sm text-muted-foreground">Manage system roles, granular permissions, and group assignments.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <TabsList className="bg-muted/50 dark:bg-muted/50 border">
            <TabsTrigger value="roles" className="gap-2 px-4">
              <ShieldCheck className="h-4 w-4" />
              Roles
            </TabsTrigger>
            <TabsTrigger value="permissions" className="gap-2 px-4">
              <Lock className="h-4 w-4" />
              Permissions
            </TabsTrigger>
          </TabsList>
        </div>
      </div>

      <TabsContent value="roles" className="m-0 focus-visible:outline-none focus-visible:ring-0">
        <SectionCard 
          title="System Roles" 
          icon={ShieldCheck} 
          description={`Total roles: ${initialRoles.length}`}
          action={<RoleFormDialog mode="create" onSuccess={handleMutationSuccess} />}
        >
          <DataTable
            columns={roleColumns}
            data={initialRoles}
            getRowId={(r) => (r as any).role_id || (r as any).id || (r as any).name || ''}
            pageSize={15}
          />
        </SectionCard>
      </TabsContent>
      
      <TabsContent value="permissions" className="m-0 focus-visible:outline-none focus-visible:ring-0">
        <SectionCard 
          title="Granular Permissions" 
          icon={Lock} 
          description={`Total permissions: ${initialPermissions.length}`}
          action={<PermissionFormDialog mode="create" onSuccess={handleMutationSuccess} />}
        >
          <DataTable
            columns={permissionColumns}
            data={initialPermissions}
            getRowId={(r) => (r as any).permission_id || (r as any).id || (r as any).name || ''}
            pageSize={20}
          />
        </SectionCard>
      </TabsContent>
    </Tabs>
  )
}
