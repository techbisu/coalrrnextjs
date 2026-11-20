'use client'

import * as React from 'react'
import { useState } from 'react'
import { Users, Plus, Pencil, Trash2, Loader2 } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'
import { MemberFormDialog } from '@/modules/paf/components/dialogs/MemberFormDialog'
import { toast } from 'sonner'

export interface PafMembersSectionProps {
  pafId?: string
  members: any[]
  censusState?: string
  t: any
  onRefresh?: () => void
}

export function PafMembersSection({
  pafId,
  members,
  censusState,
  t,
  onRefresh,
}: PafMembersSectionProps) {
  const isLocked = censusState === 'LOCKED'

  // Dialog states
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<any | null>(null)
  const [deletingMember, setDeletingMember] = useState<any | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleOpenAdd = () => {
    setEditingMember(null)
    setModalOpen(true)
  }

  const handleOpenEdit = (m: any) => {
    setEditingMember(m)
    setModalOpen(true)
  }

  const handleOpenDelete = (m: any) => {
    setDeletingMember(m)
    setDeleteModalOpen(true)
  }

  const handleDelete = async () => {
    if (!pafId || !deletingMember) return

    try {
      setSubmitting(true)
      const res = await fetch(
        `/api/paf/family/${pafId}/members/${deletingMember.member_id}`,
        { method: 'DELETE' }
      )

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to remove member')
      }

      toast.success(
        t('messages.member_deleted', { defaultMessage: 'Member removed from census record.' })
      )
      setDeleteModalOpen(false)
      onRefresh?.()
    } catch (err: any) {
      toast.error(err.message || 'Error deleting member')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <CollapsibleSectionCard
      title={t('step2.title', { defaultMessage: 'Family Members & Dependents' })}
      subtitle={t('step2.subtitle', {
        defaultMessage: 'All co-resident household members and legal heirs assessed for R&R entitlements',
      })}
      badge={<Badge variant="outline" className="text-xs bg-muted font-mono">{members.length} {t('common.members_count', { defaultMessage: 'members' })}</Badge>}
      icon={Users}
      defaultOpen={true}
    >
      <div className="space-y-4">
        {/* Top Action Bar (Add Member) */}
        {!isLocked && (
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs h-8 border-primary/30 text-primary hover:bg-primary/10"
              onClick={handleOpenAdd}
            >
              <Plus className="w-3.5 h-3.5" />
              {t('actions.add_member', { defaultMessage: 'Add Member' })}
            </Button>
          </div>
        )}

        {members.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground border border-dashed rounded-lg">
            {t('step2.empty_state', { defaultMessage: 'No additional family members registered yet.' })}
          </div>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b text-muted-foreground font-medium">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">{t('fields.name', { defaultMessage: 'Name' })}</th>
                    <th className="py-2.5 px-3">{t('fields.relation', { defaultMessage: 'Relation' })}</th>
                    <th className="py-2.5 px-3">{t('fields.age_gender', { defaultMessage: 'Age / Gender' })}</th>
                    <th className="py-2.5 px-3">{t('fields.dependency', { defaultMessage: 'Status' })}</th>
                    <th className="py-2.5 px-3">{t('fields.pan', { defaultMessage: 'PAN' })}</th>
                    {!isLocked && <th className="py-2.5 px-3 text-right">{t('common.actions', { defaultMessage: 'Actions' })}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {members.map((m: any, idx: number) => (
                    <tr key={m.member_id || idx} className="hover:bg-muted/20 transition-colors">
                      <td className="py-2 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                      <td className="py-2 px-3 font-medium text-foreground">{m.member_name}</td>
                      <td className="py-2 px-3">
                        <Badge variant="outline" className="text-xs">
                          {t(`relations.${m.relation}`, { defaultMessage: m.relation })}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-muted-foreground">
                        {m.age != null ? `${m.age} yrs` : '—'} · {m.gender || '—'}
                      </td>
                      <td className="py-2 px-3">
                        {m.is_dependent ? (
                          <Badge variant="secondary" className="text-xs bg-success-soft text-success-soft-foreground dark:bg-success-soft/30 dark:text-success-soft-foreground">
                            {t('fields.dependent', { defaultMessage: 'Dependent' })}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs text-muted-foreground">
                            {t('fields.independent', { defaultMessage: 'Independent' })}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono text-muted-foreground">
                        {m.pan_last4 ? `••••••••${m.pan_last4}` : '—'}
                      </td>
                      {!isLocked && (
                        <td className="py-2 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={() => handleOpenEdit(m)}
                              title={t('actions.edit', { defaultMessage: 'Edit Member' })}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:bg-destructive/10"
                              onClick={() => handleOpenDelete(m)}
                              title={t('actions.remove', { defaultMessage: 'Remove Member' })}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Standalone Member Form Dialog (Add / Edit) */}
      <MemberFormDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        pafId={pafId || ''}
        member={editingMember}
        onSuccess={() => {
          onRefresh?.()
        }}
      />

      {/* Delete Confirmation Modal */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('step2.delete_title', { defaultMessage: 'Remove Member' })}</DialogTitle>
            <DialogDescription>
              {t('step2.delete_confirm', {
                defaultMessage: 'Are you sure you want to remove this family member from the PAF census record?',
              })}
              {deletingMember && (
                <span className="block mt-2 font-medium text-foreground">
                  {deletingMember.member_name} ({deletingMember.relation})
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteModalOpen(false)}
              disabled={submitting}
            >
              {t('actions.cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleDelete}
              disabled={submitting}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {t('actions.remove', { defaultMessage: 'Remove' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CollapsibleSectionCard>
  )
}
