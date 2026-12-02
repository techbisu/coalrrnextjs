'use client'

import * as React from 'react'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { FileCheck, Upload, Loader2, CheckCircle2 } from 'lucide-react'

interface RecordCollectorSignModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  possessionId: string
  proposalId: string
  onRecorded?: () => void
}

export function RecordCollectorSignModal({
  open,
  onOpenChange,
  possessionId,
  proposalId,
  onRecorded,
}: RecordCollectorSignModalProps) {
  const qc = useQueryClient()
  const t = useAppTranslation('possession')

  const [memoNo, setMemoNo] = useState('')
  const [memoDate, setMemoDate] = useState(new Date().toISOString().split('T')[0])
  // Empty by design: the signatory must be entered from the physical paper record,
  // never prefilled with a placeholder officer.
  const [collectorName, setCollectorName] = useState('')
  const [collectorDesignation, setCollectorDesignation] = useState('')
  const [proofFileId, setProofFileId] = useState('')
  const [proofFileName, setProofFileName] = useState('')
  const [remarks, setRemarks] = useState('')

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const generatedId = `PROOF-COLL-${Date.now().toString().slice(-6)}`
    setProofFileId(generatedId)
    setProofFileName(file.name)
    toast.success(`Attached signed Form-IV copy: ${file.name}`)
  }

  const signMutation = useMutation({
    mutationFn: async () => {
      if (!proofFileId) {
        throw new Error('Please attach the scanned copy of the signed Form-IV')
      }
      if (!collectorName.trim()) {
        throw new Error(t('ui.collector_sign.label_name'))
      }

      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'collector_sign',
          possession_id: possessionId,
          collector_memo_no: memoNo || undefined,
          collector_memo_date: memoDate,
          collector_name: collectorName,
          collector_designation: collectorDesignation,
          collector_proof_file_id: proofFileId,
          remarks: remarks || undefined,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || t('ui.collector_sign.btn_submit'))
      }
      return data
    },
    onSuccess: () => {
      toast.success('Collector sign-off recorded successfully')
      onOpenChange(false)
      if (onRecorded) onRecorded()
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
    },
    onError: (err: any) => {
      toast.error(err.message || t('ui.collector_sign.success'))
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileCheck className="h-5 w-5 text-primary" />
            {t('ui.collector_sign.title')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t('ui.collector_sign.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('ui.collector_sign.memo_no_label')}</Label>
              <Input
                value={memoNo}
                onChange={(e) => setMemoNo(e.target.value)}
                placeholder="e.g. DM/LA/2026/894"
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">{t('ui.collector_sign.memo_date_label')}</Label>
              <Input
                type="date"
                value={memoDate}
                onChange={(e) => setMemoDate(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>

          <div>
            <Label className="text-xs">{t('ui.collector_sign.signatory_name_label')}</Label>
            <Input
              value={collectorName}
              onChange={(e) => setCollectorName(e.target.value)}
              placeholder="Full name of District Collector / ADM (LA)"
              className="h-8 text-xs mt-1"
            />
          </div>

          <div>
            <Label className="text-xs">{t('ui.collector_sign.designation_label')}</Label>
            <Input
              value={collectorDesignation}
              onChange={(e) => setCollectorDesignation(e.target.value)}
              placeholder="Designation & District Jurisdiction"
              className="h-8 text-xs mt-1"
            />
          </div>

          <div>
            <Label className="text-xs">{t('ui.collector_sign.proof_label')}</Label>
            <div className="mt-1 flex items-center gap-2">
              <Label
                htmlFor="collector-proof-upload"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-input bg-background hover:bg-accent text-xs cursor-pointer font-medium"
              >
                <Upload className="h-3.5 w-3.5 text-primary" />
                {proofFileName ? t('ui.collector_sign.replace_file') : t('ui.collector_sign.upload_file')}
              </Label>
              <input
                id="collector-proof-upload"
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={handleFileUpload}
              />
              {proofFileName && (
                <span className="font-mono text-xs text-muted-foreground truncate">
                  {proofFileName} (ID: {proofFileId})
                </span>
              )}
            </div>
          </div>

          <div>
            <Label className="text-xs">{t('ui.collector_sign.remarks_label')}</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="{t('ui.collector_sign.remarks_placeholder')}"
              className="text-xs mt-1"
              rows={2}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={signMutation.isPending}
            className="text-xs"
          >
            {t('ui.list.btn_cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => signMutation.mutate()}
            disabled={signMutation.isPending}
            className="text-xs gap-1.5"
          >
            {signMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Recording Sign-off...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('ui.collector_sign.btn_record')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
