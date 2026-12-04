'use client'

import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { toast } from 'sonner'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/shared/components/ui/dialog'
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from '@/shared/components/ui/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { MapPin, Loader2 } from 'lucide-react'
import { AreaSelect, MineSelect } from '@/shared/components/coalrr/selects'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

const scopeSchema = z.object({
  scopeLevel: z.enum(['HQ', 'AREA', 'UNIT']),
  areaCd: z.string().optional(),
  mineCd: z.string().optional(),
})

interface UserScopeDialogProps {
  userId: string
  userName: string
  currentScope?: { scopeLevel: string; areaCd?: string | null; mineCd?: string | null }
  onSuccess: () => void
  trigger?: React.ReactNode
}

export function UserScopeDialog({ userId, userName, currentScope, onSuccess, trigger }: UserScopeDialogProps) {
  const [open, setOpen] = React.useState(false)
  const t = useAppTranslation('admin')
  const [saving, setSaving] = React.useState(false)
  
  const form = useForm<z.infer<typeof scopeSchema>>({
    resolver: zodResolver(scopeSchema),
    defaultValues: { scopeLevel: 'UNIT', areaCd: '', mineCd: '' },
  })

  React.useEffect(() => {
    if (open) {
      form.reset({
        scopeLevel: (currentScope?.scopeLevel as any) || 'UNIT',
        areaCd: currentScope?.areaCd || '',
        mineCd: currentScope?.mineCd || ''
      })
    }
  }, [open, currentScope, form])

  const scopeLevel = form.watch('scopeLevel')
  const selectedArea = form.watch('areaCd')

  const prevAreaRef = React.useRef(selectedArea)
  React.useEffect(() => {
    if (prevAreaRef.current !== undefined && prevAreaRef.current !== selectedArea) {
      form.setValue('mineCd', '')
    }
    prevAreaRef.current = selectedArea
  }, [selectedArea, form])

  async function onSubmit(values: z.infer<typeof scopeSchema>) {
    setSaving(true)
    try {
      const res = await fetch(`/api/org/users/${userId}/scope`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeLevel: values.scopeLevel,
          areaCd: values.scopeLevel === 'HQ' ? null : values.areaCd,
          mineCd: values.scopeLevel === 'UNIT' ? values.mineCd : null,
        }),
      })
      const json = await res.json()
      if (!res.ok || json.error) throw new Error(json.error ?? 'Failed to assign scope')
      
      toast.success('Scope assigned successfully')
      setOpen(false)
      onSuccess()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="sm" className="h-9 px-2 text-xs gap-1" title={t('users.scope_assign_title')}>
            <MapPin className="h-3.5 w-3.5" />
            {t('users.scope')}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader>
          <DialogTitle>{t('users.scope_title')}</DialogTitle>
          <DialogDescription>
            {t('users.scope_desc', { name: userName })}
            {currentScope?.scopeLevel === 'HQ' && ` (${t('users.current_hq')})`}
            {currentScope?.scopeLevel === 'AREA' && (
              <>
                ( {t('users.current_area', { area: currentScope.areaCd || '' })} )
              </>
            )}
            {currentScope?.scopeLevel === 'UNIT' && (
              <>
                ( {t('users.current_mine', { mine: currentScope.mineCd || '' })} )
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="scopeLevel" render={({ field }) => (
              <FormItem>
                <FormLabel>{t('users.scope_level')}</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger><SelectValue placeholder="Select level" /></SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="HQ">{t('users.hq')}</SelectItem>
                    <SelectItem value="AREA">{t('users.area_level')}</SelectItem>
                    <SelectItem value="UNIT">{t('users.unit_mine_level')}</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />

            {scopeLevel !== 'HQ' && (
              <FormField control={form.control} name="areaCd" render={({ field }) => (
                <FormItem className="flex flex-col mt-2">
                  <FormLabel>{t('users.area')}</FormLabel>
                  <AreaSelect 
                    ignoreScope
                    value={field.value} 
                    onChange={field.onChange} 
                    placeholder={t('users.select_area')}
                  />
                  <FormMessage />
                </FormItem>
              )} />
            )}

            {scopeLevel === 'UNIT' && (
              <FormField control={form.control} name="mineCd" render={({ field }) => (
                <FormItem className="flex flex-col mt-2">
                  <FormLabel>{t('users.mine_unit')}</FormLabel>
                  <MineSelect 
                    areaCd={selectedArea}
                    ignoreScope
                    value={field.value} 
                    onChange={field.onChange} 
                    placeholder={t('users.select_mine')}
                    disabled={!selectedArea}
                  />
                  <FormMessage />
                </FormItem>
              )} />
            )}

            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => setOpen(false)} disabled={saving}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('users.saving')}</> : t('users.confirm_assignment')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
