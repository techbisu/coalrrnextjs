'use client'

import * as React from 'react'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface PayrollComplianceTabProps {
  payroll: {
    id: string
    payroll_code: string
    state: string
    meta?: string | null
  }
}

export function PayrollComplianceTab({ payroll }: PayrollComplianceTabProps) {
  const t = useAppTranslation('payroll_builder')
  let contextData: Record<string, any> = {}
  if (payroll.meta) {
    try {
      contextData = typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta
    } catch {
      contextData = {}
    }
  }

  return (
    <div className="space-y-4">
      <GenericChecklistWorkspace
        moduleCode={MODULE_CODES.COMPENSATION_PAYROLL}
        checkableType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
        checkableId={payroll.id}
        title={t('compliance_title', 'Compensation Payroll Statutory Compliance')}
        description={t('compliance_desc', 'Dynamic checklist rules engine validating Anti-Duplication CL-1.1(3), valuation certificates, and multi-department clearances.')}
        proposalContext={{
          payroll_id: payroll.id,
          payroll_code: payroll.payroll_code,
          state: payroll.state,
          ...contextData,
        }}
      />
    </div>
  )
}
