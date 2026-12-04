'use client'

import * as React from 'react'
import { useState } from 'react'
import {
  GenericWorkflowHeroHeader,
  type GenericWorkflowHeroHeaderProps,
} from './GenericWorkflowHeroHeader'
import { GenericWorkflowKpiStrip, type WorkflowKpiTileConfig } from './GenericWorkflowKpiStrip'
import { GenericWorkflowActionCenter } from './GenericWorkflowActionCenter'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/shared/components/ui/tabs'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface WorkflowWorkspaceTab {
  id: string
  label: string
  icon?: LucideIcon
  badge?: React.ReactNode
  content: React.ReactNode
}

export interface GenericWorkflowWorkspaceProps extends GenericWorkflowHeroHeaderProps {
  /** KPI Tiles displayed in the universal strip below the header */
  kpiTiles?: WorkflowKpiTileConfig[]
  /** Custom KPI strip slot override */
  kpiSlot?: React.ReactNode
  /** Tab navigation items in the main left column */
  tabs: WorkflowWorkspaceTab[]
  /** Default active tab id */
  defaultTab?: string
  /** Controlled active tab id */
  activeTab?: string
  /** Tab change callback */
  onTabChange?: (tabId: string) => void
  /** Optional stage progress stepper slot rendered below the hero header */
  stageProgressSlot?: React.ReactNode
  /** Optional metadata breakdown card in the Action Center */
  metadataSlot?: React.ReactNode
  /** Additional custom cards in the right sidebar below the Action Center */
  sidebarSlot?: React.ReactNode
  /** Layout direction / structure */
  layout?: 'two-column' | 'single-column'
}

export function GenericWorkflowWorkspace({
  entityType,
  entityId,
  entityCode,
  title,
  subtitle,
  breadcrumbs,
  badges,
  initialState,
  primaryActionLabel,
  additionalDropdownActions,
  onActionSuccess,
  hideFileManager,
  hideDossier,
  kpiTiles,
  kpiSlot,
  tabs,
  defaultTab,
  activeTab: controlledTab,
  onTabChange,
  stageProgressSlot,
  metadataSlot,
  sidebarSlot,
  layout = 'two-column',
  className,
}: GenericWorkflowWorkspaceProps) {
  const [internalTab, setInternalTab] = useState<string>(
    controlledTab ?? defaultTab ?? tabs[0]?.id ?? 'details'
  )

  const currentTab = controlledTab ?? internalTab

  const handleSelectTab = (tabId: string) => {
    if (!controlledTab) {
      setInternalTab(tabId)
    }
    onTabChange?.(tabId)
  }

  return (
    <div className={cn('space-y-6', className)}>
      {/* 1. Universal Workflow Hero Header */}
      <GenericWorkflowHeroHeader
        entityType={entityType}
        entityId={entityId}
        entityCode={entityCode}
        title={title}
        subtitle={subtitle}
        breadcrumbs={breadcrumbs}
        badges={badges}
        initialState={initialState}
        primaryActionLabel={primaryActionLabel}
        additionalDropdownActions={additionalDropdownActions}
        onActionSuccess={onActionSuccess}
        hideFileManager={hideFileManager}
        hideDossier={hideDossier}
      />

      {/* Slim Stage Progress Stepper (DEC-40) */}
      {stageProgressSlot}

      {/* 2. Universal KPI Strip (or custom slot) */}
      {kpiSlot ? kpiSlot : kpiTiles && kpiTiles.length > 0 ? (
        <GenericWorkflowKpiStrip tiles={kpiTiles} />
      ) : null}

      {/* 3. Main Workspace Layout */}
      {layout === 'two-column' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Left Column (8 cols): Tabs Container */}
          <div className="lg:col-span-8 space-y-6">
            <Tabs value={currentTab} onValueChange={handleSelectTab} className="w-full">
              <TabsList className="w-fit flex-wrap">
                {tabs.map((tab) => {
                  const TabIcon = tab.icon
                  return (
                    <TabsTrigger
                      key={tab.id}
                      value={tab.id}
                      onClick={() => handleSelectTab(tab.id)}
                      className="gap-1.5"
                    >
                      {TabIcon && <TabIcon className="h-3.5 w-3.5" />}
                      <span>{tab.label}</span>
                      {tab.badge}
                    </TabsTrigger>
                  )
                })}
              </TabsList>

              {tabs.map((tab) => (
                <TabsContent key={tab.id} value={tab.id} className="mt-4 focus-visible:ring-2 focus-visible:ring-brand-ring">
                  {tab.content}
                </TabsContent>
              ))}
            </Tabs>
          </div>

          {/* Right Sidebar Column (4 cols): Action Center + Metadata Slots */}
          <div className="lg:col-span-4 space-y-6">
            <GenericWorkflowActionCenter
              entityType={entityType}
              entityId={entityId}
              onNavigateTab={handleSelectTab}
              onActionSuccess={onActionSuccess}
              metadataSlot={metadataSlot}
            />
            {sidebarSlot}
          </div>
        </div>
      ) : (
        /* Single Column Layout */
        <div className="space-y-6">
          <Tabs value={currentTab} onValueChange={handleSelectTab} className="w-full">
            <TabsList className="w-fit flex-wrap">
              {tabs.map((tab) => {
                const TabIcon = tab.icon
                return (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    onClick={() => handleSelectTab(tab.id)}
                    className="gap-1.5"
                  >
                    {TabIcon && <TabIcon className="h-3.5 w-3.5" />}
                    <span>{tab.label}</span>
                    {tab.badge}
                  </TabsTrigger>
                )
              })}
            </TabsList>

            {tabs.map((tab) => (
              <TabsContent key={tab.id} value={tab.id} className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                {tab.content}
              </TabsContent>
            ))}
          </Tabs>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <GenericWorkflowActionCenter
              entityType={entityType}
              entityId={entityId}
              onNavigateTab={handleSelectTab}
              onActionSuccess={onActionSuccess}
              metadataSlot={metadataSlot}
            />
            {sidebarSlot}
          </div>
        </div>
      )}
    </div>
  )
}
