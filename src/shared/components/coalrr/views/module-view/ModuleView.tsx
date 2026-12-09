'use client'

import * as React from 'react'
import dynamic from 'next/dynamic'
import { PermissionGate } from './PermissionGate'
import { ModuleErrorBoundary } from './ModuleErrorBoundary'
import { ViewSkeleton } from './ViewSkeleton'

/**
 * Module view registry.
 *
 * IMPORTANT (Next.js App Router): `dynamic()` only produces a real separate
 * chunk when it is called from a Client Component. This file is the client
 * boundary; calling `dynamic()` from a `page.tsx` (a Server Component) silently
 * leaves the view in the route bundle. Every heavy view therefore enters here,
 * behind `PermissionGate`, so an unauthorized or uninterested user downloads
 * none of it.
 */

const DisbursementView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/DisbursementWorkspaceView').then((m) => ({
      default: m.DisbursementWorkspaceView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const PayrollBuilderView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/PayrollBuilderView').then((m) => ({
      default: m.PayrollBuilderView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const RnrAssetView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/RnrAssetView').then((m) => ({
      default: m.RnrAssetView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const ResettlementColonyView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/ResettlementColonyView').then((m) => ({
      default: m.ResettlementColonyView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const EmploymentView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/EmploymentView').then((m) => ({
      default: m.EmploymentView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const NominationView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/NominationView').then((m) => ({
      default: m.NominationView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const PafCensusView = dynamic(
  () =>
    import('@/modules/paf/components/PafCensusView').then((m) => ({
      default: m.PafCensusView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const PaymentLedgerView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/PaymentLedgerView').then((m) => ({
      default: m.PaymentLedgerView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const WorkflowInboxView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/WorkflowInboxView').then((m) => ({
      default: m.WorkflowInboxView,
    })),
  { loading: () => <ViewSkeleton /> }
)

const LandPurchaseTallyView = dynamic(
  () =>
    import('@/shared/components/coalrr/views/LandPurchaseTallyView').then((m) => ({
      default: m.LandPurchaseTallyView,
    })),
  { loading: () => <ViewSkeleton /> }
)

interface ModuleViewEntry {
  permission: string | readonly string[]
  Component: React.ComponentType
}

const MODULE_VIEWS = {
  disbursement: { permission: 'disbursement.view', Component: DisbursementView },
  payrolls: { permission: 'payroll.view', Component: PayrollBuilderView },
  'rnr-asset': { permission: 'rnr.view', Component: RnrAssetView },
  'resettlement-colony': {
    permission: ['rnr.view', 'colony.view', 'possession.view'],
    Component: ResettlementColonyView,
  },
  employment: { permission: 'employment.view', Component: EmploymentView },
  nomination: { permission: 'employment.view', Component: NominationView },
  'paf-census': { permission: 'paf.view', Component: PafCensusView },
  'payment-ledger': { permission: 'disbursement.view', Component: PaymentLedgerView },
  workflows: { permission: 'workflow.view', Component: WorkflowInboxView },
  'land-purchase-tally': {
    permission: ['acquisition.view', 'payroll.view'],
    Component: LandPurchaseTallyView,
  },
} satisfies Record<string, ModuleViewEntry>

export type ModuleViewId = keyof typeof MODULE_VIEWS

export interface ModuleViewProps {
  view: ModuleViewId
}

export function ModuleView({ view }: ModuleViewProps) {
  const { Component, permission } = MODULE_VIEWS[view]

  return (
    <PermissionGate permission={permission}>
      <ModuleErrorBoundary module={view}>
        <Component />
      </ModuleErrorBoundary>
    </PermissionGate>
  )
}
