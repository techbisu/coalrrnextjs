'use client'

import * as React from 'react'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerClose,
} from '@/shared/components/ui/drawer'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { CbaChecklistTab } from './tabs/CbaChecklistTab'
import { X, ListChecks } from 'lucide-react'

export interface PossessionChecklistDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  proposalCode?: string
  /** Called when the checklist reaches full mandatory verification. */
  onAllVerified?: () => void
}

/**
 * PossessionChecklistDrawer (Plan 14.08) — right-hand sliding drawer that
 * surfaces the CBA statutory verification checklist without leaving the
 * workspace tab context. Officers can verify/reject items inline; the
 * workspace query cache is invalidated by the underlying CbaChecklistTab.
 */
export function PossessionChecklistDrawer({
  open,
  onOpenChange,
  proposalId,
  proposalCode,
  onAllVerified,
}: PossessionChecklistDrawerProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} direction="right">
      <DrawerContent className="sm:max-w-md w-full">
        <DrawerHeader className="border-b border-border/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                <ListChecks className="h-4 w-4" />
              </div>
              <div>
                <DrawerTitle className="text-sm font-bold">
                  CBA Statutory Checklist
                </DrawerTitle>
                <DrawerDescription className="text-xs">
                  {proposalCode ? `Proposal ${proposalCode} — verify each mandatory invariant before dispatch.` : 'Verify each mandatory invariant before dispatch.'}
                </DrawerDescription>
              </div>
            </div>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <X className="h-4 w-4" />
              </Button>
            </DrawerClose>
          </div>
        </DrawerHeader>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <CbaChecklistTab
            proposalId={proposalId}
            proposalCode={proposalCode}
          />
        </div>
      </DrawerContent>
    </Drawer>
  )
}