'use client'

import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { toast } from 'sonner'
import { createRoleAction, updateRoleAction } from '@/modules/admin/roles/presentation/actions'
import { Plus } from 'lucide-react'

import { roleSchema } from '@/shared/schemas/role.schema'
export function RoleFormDialog({ mode, initialData, onSuccess, trigger }: {
  mode: 'create' | 'edit'
  initialData?: any
  onSuccess: () => void
  trigger?: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const [isLoading, setIsLoading] = React.useState(false)

  const form = useForm<z.infer<typeof roleSchema>>({
    resolver: zodResolver(roleSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      name: initialData?.name || '',
      display_name: initialData?.display_name || '',
      description: initialData?.description || '',
      is_system: initialData?.is_system || false,
    },
  })

  React.useEffect(() => {
    if (open && initialData) {
      form.reset({
        name: initialData.name || '',
        display_name: initialData.display_name || '',
        description: initialData.description || '',
        is_system: initialData.is_system || false,
      })
    } else if (open && !initialData) {
      form.reset({
        name: '', display_name: '', description: '', is_system: false,
      })
    }
  }, [open, initialData, form])

  async function onSubmit(values: z.infer<typeof roleSchema>) {
    setIsLoading(true)
    try {
      if (mode === 'create') {
        const result = await createRoleAction(values)
        if (result.error) throw new Error(result.error)
        toast.success('Role created successfully')
      } else {
        const roleId = initialData.role_id || initialData.id
        const result = await updateRoleAction(roleId, values)
        if (result.error) throw new Error(result.error)
        toast.success('Role updated successfully')
      }
      setOpen(false)
      onSuccess()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="gap-2">
            <Plus className="h-4 w-4" />
            Create Role
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Create New Role' : 'Edit Role'}</DialogTitle>
          <DialogDescription>
            {mode === 'create' ? 'Add a new RBAC role to the system.' : 'Modify role details.'}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control as any}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Role Key (UPPER_SNAKE_CASE)</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. UNIT_SURVEYOR"
                                            {...field}
                      onChange={(e) => {
                        const normalized = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_]+/g, '_')
                          .replace(/_+/g, '_')
                          .replace(/^_+|_+$/g, '')
                        field.onChange(normalized)
                      }}
                      onBlur={(e) => {
                        const normalized = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_]+/g, '_')
                          .replace(/_+/g, '_')
                          .replace(/^_+|_+$/g, '')
                        field.onChange(normalized)
                        field.onBlur()
                      }}
                      disabled={mode === 'edit'}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control as any}
              name="display_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Display Name</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="e.g. Unit Surveyor" 
                      {...field} 
                      onChange={(e) => {
                        field.onChange(e)
                        if (mode === 'create') {
                          const autoName = e.target.value
                            .trim()
                            .toUpperCase()
                            .replace(/[^A-Z0-9]+/g, '_')
                            .replace(/_+/g, '_')
                            .replace(/^_+|_+$/g, '')
                          form.setValue('name', autoName, { shouldValidate: true })
                        }
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control as any}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Brief description of the role..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {mode === 'create' && (
              <FormField
                control={form.control as any}
                name="is_system"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                      <FormLabel>System Role</FormLabel>
                      <p className="text-sm text-muted-foreground">
                        System roles cannot be deleted.
                      </p>
                    </div>
                  </FormItem>
                )}
              />
            )}
            <DialogFooter>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? 'Saving...' : 'Save changes'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
