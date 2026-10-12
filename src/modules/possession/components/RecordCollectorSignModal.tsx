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

  const [memoNo, setMemoNo] = useState('')
  const [memoDate, setMemoDate] = useState(new Date().toISOString().split('T')[0])
  const [collectorName, setCollectorName] = useState('Dr. A. Banerjee')
  const [collectorDesignation, setCollectorDesignation] = useState('District Collector & District Magistrate')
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
        throw new Error('Collector name is required')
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
        throw new Error(data.error || 'Failed to record Collector signature')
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
      toast.error(err.message || 'Error recording Collector signature')
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileCheck className="h-5 w-5 text-primary" />
            Record District Collector Sign-Off (EXTERNAL_OFFLINE)
          </DialogTitle>
          <DialogDescription className="text-xs">
            Enter endorsement details from the physical Form-IV executed on ₹10 stamp paper and attach the scanned return copy.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-[11px]">Collector Endorsement Memo No.</Label>
              <Input
                value={memoNo}
                onChange={(e) => setMemoNo(e.target.value)}
                placeholder="e.g. DM/LA/2026/894"
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px]">Endorsement Date</Label>
              <Input
                type="date"
                value={memoDate}
                onChange={(e) => setMemoDate(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>

          <div>
            <Label className="text-[11px]">Signatory Officer Name</Label>
            <Input
              value={collectorName}
              onChange={(e) => setCollectorName(e.target.value)}
              placeholder="Full name of District Collector / ADM (LA)"
              className="h-8 text-xs mt-1"
            />
          </div>

          <div>
            <Label className="text-[11px]">Official Designation</Label>
            <Input
              value={collectorDesignation}
              onChange={(e) => setCollectorDesignation(e.target.value)}
              placeholder="Designation & District Jurisdiction"
              className="h-8 text-xs mt-1"
            />
          </div>

          <div>
            <Label className="text-[11px]">Scanned Form-IV Stamp Copy (PDF / Scan Image)</Label>
            <div className="mt-1 flex items-center gap-2">
              <Label
                htmlFor="collector-proof-upload"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-input bg-background hover:bg-accent text-xs cursor-pointer font-medium"
              >
                <Upload className="h-3.5 w-3.5 text-primary" />
                {proofFileName ? 'Replace File' : 'Upload Scanned Copy'}
              </Label>
              <input
                id="collector-proof-upload"
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={handleFileUpload}
              />
              {proofFileName && (
                <span className="font-mono text-[11px] text-muted-foreground truncate">
                  {proofFileName} (ID: {proofFileId})
                </span>
              )}
            </div>
          </div>

          <div>
            <Label className="text-[11px]">Additional Remarks / Endorsement Notes</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Any conditions or remarks recorded on the physical deed..."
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
            Cancel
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
                Record Collector Sign-off
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
