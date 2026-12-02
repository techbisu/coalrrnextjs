'use client'

import * as React from 'react'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Can } from '@/core/authorization/components/Can'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  FileText,
  ShieldCheck,
  Building,
  MapPin,
  Clock,
  Loader2,
  ExternalLink,
  Edit3,
} from 'lucide-react'

export interface CbaChecklistItem {
  chk_code: string
  title: string
  description: string
  is_mandatory: boolean
  status: 'VERIFIED' | 'PENDING' | 'NOT_APPLICABLE' | 'REJECTED'
  document_reference?: string | null
  document_date?: string | null
  remarks?: string | null
  verified_by?: string | null
  verified_at?: string | null
}

interface CbaChecklistTabProps {
  proposalId: string
  proposalCode?: string
}

export function CbaChecklistTab({ proposalId, proposalCode }: CbaChecklistTabProps) {
  const qc = useQueryClient()
  const t = useAppTranslation('possession')
  const [editingItem, setEditingItem] = useState<CbaChecklistItem | null>(null)
  const [modalStatus, setModalStatus] = useState<'VERIFIED' | 'NOT_APPLICABLE' | 'REJECTED'>('VERIFIED')
  const [docRef, setDocRef] = useState('')
  const [docDate, setDocDate] = useState(new Date().toISOString().split('T')[0])
  const [remarks, setRemarks] = useState('')
  const [verifiedBy, setVerifiedBy] = useState('Mining Officer (L&RE)')

  // Fetch CBA Checklist
  const { data: res, isLoading } = useQuery<{ data: CbaChecklistItem[] }>({
    queryKey: ['cba_checklist', proposalId],
    queryFn: async () => {
      const r = await fetch(`/api/possession?proposal_id=${proposalId}&action=cba_checklist`)
      if (!r.ok) throw new Error('Failed to load CBA checklist')
      return r.json()
    },
  })

  const items = res?.data || []

  const verifiedCount = items.filter((i) => i.status === 'VERIFIED' || i.status === 'NOT_APPLICABLE').length
  const totalCount = items.length
  const progressPercent = totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 0
  const allMandatoryVerified = items
    .filter((i) => i.is_mandatory)
    .every((i) => i.status === 'VERIFIED' || i.status === 'NOT_APPLICABLE')

  // Mutation to update item
  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingItem) return
      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_cba_checklist_item',
          proposal_id: proposalId,
          chk_code: editingItem.chk_code,
          status: modalStatus,
          document_reference: docRef.trim() || undefined,
          document_date: docDate || undefined,
          remarks: remarks.trim() || undefined,
          verified_by: verifiedBy.trim() || undefined,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update checklist item')
      return data
    },
    onSuccess: () => {
      toast.success('Checklist Item Verified', {
        description: `Rule ${editingItem?.chk_code} updated to ${modalStatus}.`,
      })
      qc.invalidateQueries({ queryKey: ['cba_checklist', proposalId] })
      setEditingItem(null)
    },
    onError: (err: any) => {
      toast.error('Verification Error', { description: err.message })
    },
  })

  const openVerifyModal = (item: CbaChecklistItem) => {
    setEditingItem(item)
    setModalStatus(item.status === 'NOT_APPLICABLE' ? 'NOT_APPLICABLE' : 'VERIFIED')
    setDocRef(item.document_reference || '')
    setDocDate(item.document_date || new Date().toISOString().split('T')[0])
    setRemarks(item.remarks || '')
    setVerifiedBy(item.verified_by || 'Mining Officer (L&RE)')
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12 text-xs text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-primary" /> Loading statutory CBA checklist...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Overview Progress Banner */}
      <Card className="border border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  {t('ui.overview.gate_card_title', { defaultValue: 'Statutory CBA Act Verification Checklist' })}
                  <Badge variant="outline" className="text-xs font-mono uppercase bg-primary/5 text-primary border-primary/20">
                    {t('ui.overview.gate_card_title', { defaultValue: 'CBA Act 1957 (Sections 9, 10, 11, 12)' })}
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('ui.overview.gate_card_desc', { defaultValue: 'Statutory prerequisites mandated prior to physical possession of coal-bearing land.' })}
                </CardDescription>
              </div>
            </div>

            <div className="text-right">
              <span className="text-xl font-bold font-mono text-foreground">{progressPercent}%</span>
              <span className="text-xs text-muted-foreground block">
                {verifiedCount} of {totalCount} verified
              </span>
            </div>
          </div>
          <div className="mt-2.5">
            <Progress value={progressPercent} className="h-2" />
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {allMandatoryVerified ? (
            <div className="p-2.5 rounded-md bg-success-soft border border-success/30 text-success text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                All mandatory statutory clearances satisfied. This CBA possession proposal is fully verified for field handover.
              </span>
            </div>
          ) : (
            <div className="p-2.5 rounded-md bg-warning-soft border border-warning/30 text-warning text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                Mandatory statutory clearances pending. Complete checklist verifications before signing the Form-IV handover.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Checklist Rules List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Statutory Verification Items (9 Rules)
          </h3>
          <span className="text-xs text-muted-foreground">Proposal: {proposalCode}</span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {items.map((item, index) => {
            const isVerified = item.status === 'VERIFIED'
            const isPending = item.status === 'PENDING'
            const isNa = item.status === 'NOT_APPLICABLE'

            return (
              <div
                key={item.chk_code}
                className={`p-3.5 rounded-lg border transition-all bg-card ${
                  isVerified
                    ? 'border-success/30 hover:border-success/60'
                    : isPending
                    ? 'border-warning/30 hover:border-warning/60'
                    : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-muted-foreground">#{index + 1}</span>
                      <h4 className="text-xs font-bold text-foreground">{item.title}</h4>
                      {item.is_mandatory ? (
                        <Badge variant="outline" className="text-xs border-destructive/40 text-destructive bg-destructive-soft">
                          Mandatory
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          Conditional
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{item.description}</p>

                    {/* Metadata preview if verified */}
                    {(item.document_reference || item.verified_by) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono text-muted-foreground">
                        {item.document_reference && (
                          <span className="flex items-center gap-1">
                            <FileText className="h-3 w-3 text-primary" /> Ref: {item.document_reference}
                          </span>
                        )}
                        {item.document_date && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" /> Date: {item.document_date}
                          </span>
                        )}
                        {item.verified_by && (
                          <span className="flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3 text-success" /> Verified by: {item.verified_by}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isVerified ? (
                      <Badge variant="outline" className="border-success text-success bg-success-soft text-xs gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </Badge>
                    ) : isNa ? (
                      <Badge variant="outline" className="text-muted-foreground text-xs">
                        N/A
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning text-warning bg-warning-soft text-xs gap-1">
                        <Clock className="h-3 w-3" /> Pending
                      </Badge>
                    )}

                    <Can permission="possession.dispatch">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openVerifyModal(item)}
                        className="h-7 text-xs gap-1"
                      >
                        <Edit3 className="h-3 w-3" /> Verify
                      </Button>
                    </Can>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Verification Modal */}
      {editingItem && (
        <Dialog open={Boolean(editingItem)} onOpenChange={(open) => !open && setEditingItem(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {t('ui.overview.gate_card_title', { defaultValue: 'Verify Statutory Requirement' })}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {editingItem.title} ({editingItem.chk_code})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 py-2 text-xs">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('ui.overview.gate_card_title', { defaultValue: 'Verification Compliance Status *' })}</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant={modalStatus === 'VERIFIED' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setModalStatus('VERIFIED')}
                    className="h-8 text-xs font-semibold"
                  >
                    Verified
                  </Button>
                  <Button
                    type="button"
                    variant={modalStatus === 'NOT_APPLICABLE' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setModalStatus('NOT_APPLICABLE')}
                    className="h-8 text-xs"
                  >
                    Not Applicable
                  </Button>
                  <Button
                    type="button"
                    variant={modalStatus === 'REJECTED' ? 'destructive' : 'outline'}
                    size="sm"
                    onClick={() => setModalStatus('REJECTED')}
                    className="h-8 text-xs"
                  >
                    Rejected
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Gazette / Order / Reference Number</Label>
                <Input
                  value={docRef}
                  onChange={(e) => setDocRef(e.target.value)}
                  placeholder="e.g. S.O. 1284(E) / Gazette No. 41"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Notification / Endorsement Date</Label>
                <Input
                  type="date"
                  value={docDate}
                  onChange={(e) => setDocDate(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Verifying Officer Name</Label>
                <Input
                  value={verifiedBy}
                  onChange={(e) => setVerifiedBy(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Compliance Remarks</Label>
                <Textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Record verification notes, gazette citations, or boundary checks."
                  className="text-xs h-16 resize-none"
                />
              </div>
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t">
              <Button variant="ghost" size="sm" onClick={() => setEditingItem(null)} className="text-xs">
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => updateMutation.mutate()}
                disabled={updateMutation.isPending}
                className="gap-1.5 text-xs bg-primary hover:bg-primary/90 font-semibold"
              >
                {updateMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save Verification
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
