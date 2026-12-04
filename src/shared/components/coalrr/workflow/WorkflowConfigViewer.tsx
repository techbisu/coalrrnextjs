'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Layers,
  GitBranch,
  Table as TableIcon,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Lock,
  Edit3,
  ShieldCheck,
  RefreshCw,
  Eye,
  FileText,
  BadgeAlert,
  ArrowRight,
  Database,
  Cpu,
  BookOpen,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface WorkflowConfigResponse {
  machines: string[]
  states: Array<{
    state_code: string
    state_name: string
    phase_category: string
    allows_edit: boolean
    allows_plot_edit: boolean
    requires_review: boolean
    is_active: boolean
  }>
  transitions: Array<{
    transition_id: number
    from_state: string
    to_state: string
    required_role: string
    required_permission: string
    routing_type: string
    is_active: boolean
  }>
  groups: Array<{
    id: string
    group_code: string
    group_name: string
    display_order: number
    workflow_state_code: string
    required_for_transition: string | null
    process_code: string
  }>
  recipes: Array<{
    id: string
    stepKey: string
    stepOrder: number
    requiredRole: string
    taskType: string
    completionSource: string
    completionKey: string | null
    sectionKey: string | null
    isBlocking: boolean
    groupCode?: string
    groupName?: string
    processCode?: string
    workflowStateCode?: string
  }>
}

export function WorkflowConfigViewer() {
  const t = useAppTranslation('workflow')

  const [activeTab, setActiveTab] = useState<'machines' | 'recipes'>('machines')
  const [selectedMachine, setSelectedMachine] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<string>('ALL')

  const { data: configResponse, isLoading, refetch } = useQuery<{ data: WorkflowConfigResponse }>({
    queryKey: ['workflow-config-registry'],
    queryFn: async () => {
      const res = await fetch('/api/workflow/config')
      if (!res.ok) throw new Error('Failed to load workflow configuration')
      return res.json()
    },
    staleTime: 60 * 1000,
  })

  const config = configResponse?.data
  const machines = config?.machines || []
  const states = config?.states || []
  const transitions = config?.transitions || []
  const groups = config?.groups || []
  const recipes = config?.recipes || []

  // Filtered recipes
  const filteredRecipes = useMemo(() => {
    return recipes.filter((r) => {
      if (selectedMachine !== 'ALL' && r.processCode !== selectedMachine) return false
      if (sourceFilter !== 'ALL' && r.completionSource !== sourceFilter) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const stepKey = r.stepKey.toLowerCase()
        const role = (r.requiredRole || '').toLowerCase()
        const group = (r.groupCode || '').toLowerCase()
        const section = (r.sectionKey || '').toLowerCase()
        const compKey = (r.completionKey || '').toLowerCase()
        return (
          stepKey.includes(q) ||
          role.includes(q) ||
          group.includes(q) ||
          section.includes(q) ||
          compKey.includes(q)
        )
      }
      return true
    })
  }, [recipes, selectedMachine, sourceFilter, searchQuery])

  // Filtered groups
  const filteredGroups = useMemo(() => {
    return groups.filter((g) => {
      if (selectedMachine !== 'ALL' && g.process_code !== selectedMachine) return false
      return true
    })
  }, [groups, selectedMachine])

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Cpu className="h-6 w-6 text-primary" />
              <span>{t('workflow_config_title', 'Workflow State Machine & Recipe Catalog')}</span>
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold">
              Single Spine
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {t(
              'workflow_config_desc',
              'Read-only authoritative inspection of canonical state machines, transition permissions, and Phase-3 step recipes.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Machine Filter */}
          <Select value={selectedMachine} onValueChange={setSelectedMachine}>
            <SelectTrigger className="w-[180px] h-8 text-xs font-semibold">
              <SelectValue placeholder="All Machines" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Machines</SelectItem>
              {machines.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={() => refetch()} className="h-8 gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t('refresh', 'Refresh')}</span>
          </Button>
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-full">
        <TabsList className="w-fit">
          <TabsTrigger value="machines" className="text-xs gap-1.5">
            <GitBranch className="h-3.5 w-3.5" />
            <span>{t('states_and_transitions', 'States & Transitions')}</span>
          </TabsTrigger>
          <TabsTrigger value="recipes" className="text-xs gap-1.5">
            <BookOpen className="h-3.5 w-3.5" />
            <span>{t('phase_3_recipes', 'Phase-3 Recipes Catalog')}</span>
            <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0 font-mono">
              {filteredRecipes.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: States, Transitions, and Groups */}
        <TabsContent value="machines" className="mt-4 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* States & Capability Flags */}
            <Card className="border shadow-xs">
              <CardHeader className="p-4 pb-2 border-b bg-muted/20">
                <CardTitle className="text-sm font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Database className="h-4 w-4 text-primary" />
                    {t('states_catalog', 'Canonical Workflow States')} ({states.length})
                  </span>
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('states_desc', 'States with capability flags governing editing and review behavior.')}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/50 border-b font-semibold text-muted-foreground">
                    <tr>
                      <th className="p-2.5 pl-4">State Code</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-center">Edit Allowed</th>
                      <th className="p-2.5 text-center">Plot Edit</th>
                      <th className="p-2.5 text-center pr-4">Review Req.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {states.map((st) => (
                      <tr key={st.state_code} className="hover:bg-muted/20">
                        <td className="p-2.5 pl-4 font-mono font-bold text-foreground">
                          {st.state_code}
                          <span className="block text-xs font-sans font-normal text-muted-foreground">
                            {st.state_name}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <Badge variant="outline" className="text-xs uppercase font-mono">
                            {st.phase_category}
                          </Badge>
                        </td>
                        <td className="p-2.5 text-center">
                          {st.allows_edit ? (
                            <CheckCircle2 className="h-4 w-4 text-success-600 inline" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-muted-foreground inline opacity-60" />
                          )}
                        </td>
                        <td className="p-2.5 text-center">
                          {st.allows_plot_edit ? (
                            <CheckCircle2 className="h-4 w-4 text-success-600 inline" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-muted-foreground inline opacity-60" />
                          )}
                        </td>
                        <td className="p-2.5 text-center pr-4">
                          {st.requires_review ? (
                            <Badge className="bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30 text-xs">
                              YES
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground opacity-50">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Transitions & Permissions */}
            <Card className="border shadow-xs">
              <CardHeader className="p-4 pb-2 border-b bg-muted/20">
                <CardTitle className="text-sm font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ArrowRight className="h-4 w-4 text-primary" />
                    {t('transitions_catalog', 'Workflow Transitions')} ({transitions.length})
                  </span>
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('transitions_desc', 'Permitted state moves, required roles, and permissions.')}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/50 border-b font-semibold text-muted-foreground">
                    <tr>
                      <th className="p-2.5 pl-4">From → To</th>
                      <th className="p-2.5">Required Role</th>
                      <th className="p-2.5">Required Permission</th>
                      <th className="p-2.5 pr-4">Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {transitions.map((tr) => (
                      <tr key={tr.transition_id} className="hover:bg-muted/20">
                        <td className="p-2.5 pl-4 font-mono font-bold text-foreground">
                          <span>{tr.from_state}</span>
                          <span className="text-muted-foreground mx-1">→</span>
                          <span className="text-success-700 dark:text-success-400">{tr.to_state}</span>
                        </td>
                        <td className="p-2.5 font-medium">{tr.required_role}</td>
                        <td className="p-2.5 font-mono text-xs text-muted-foreground">
                          {tr.required_permission || '—'}
                        </td>
                        <td className="p-2.5 pr-4">
                          <Badge variant="outline" className="text-xs font-mono">
                            {tr.routing_type}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          {/* Process Step Groups Hierarchy */}
          <Card className="border shadow-xs">
            <CardHeader className="p-4 pb-2 border-b bg-muted/20">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-primary" />
                <span>{t('step_groups_hierarchy', 'Process Step Groups (Sequential Stages)')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b font-semibold text-muted-foreground">
                  <tr>
                    <th className="p-2.5 pl-4">Order</th>
                    <th className="p-2.5">Machine</th>
                    <th className="p-2.5">Group Code</th>
                    <th className="p-2.5">Group Name</th>
                    <th className="p-2.5">Mapped State</th>
                    <th className="p-2.5 pr-4">Forward Stage Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredGroups.map((g) => (
                    <tr key={g.id} className="hover:bg-muted/20">
                      <td className="p-2.5 pl-4 font-mono font-bold">{g.display_order}</td>
                      <td className="p-2.5">
                        <Badge variant="secondary" className="font-mono text-xs">
                          {g.process_code}
                        </Badge>
                      </td>
                      <td className="p-2.5 font-mono font-semibold text-foreground">{g.group_code}</td>
                      <td className="p-2.5">{g.group_name}</td>
                      <td className="p-2.5 font-mono text-primary font-medium">{g.workflow_state_code}</td>
                      <td className="p-2.5 pr-4 font-mono text-success-700 dark:text-success-400 font-semibold">
                        {g.required_for_transition || 'NONE'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: Phase-3 RECIPES Catalog */}
        <TabsContent value="recipes" className="mt-4 space-y-4">
          <Card className="border shadow-xs">
            <CardHeader className="p-4 pb-3 border-b bg-muted/20">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <BookOpen className="h-5 w-5 text-primary" />
                    <span>{t('recipes_table_title', 'Phase-3 Process Step Recipes Catalog')}</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t(
                      'recipes_table_desc',
                      'Deterministic registry of step definitions: completion source, completion key, section key, and stage gates.'
                    )}
                  </CardDescription>
                </div>

                {/* Filters */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder={t('search_recipes', 'Search key, role, section...')}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-8 h-8 text-xs w-[200px]"
                    />
                  </div>

                  <Select value={sourceFilter} onValueChange={setSourceFilter}>
                    <SelectTrigger className="w-[140px] h-8 text-xs font-semibold">
                      <SelectValue placeholder="Source" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Sources</SelectItem>
                      <SelectItem value="MANUAL">MANUAL</SelectItem>
                      <SelectItem value="EVENT">EVENT</SelectItem>
                      <SelectItem value="FACT">FACT</SelectItem>
                      <SelectItem value="SECTION">SECTION</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b font-semibold text-muted-foreground">
                  <tr>
                    <th className="p-2.5 pl-4">Order</th>
                    <th className="p-2.5">Group / Phase</th>
                    <th className="p-2.5">Step Key</th>
                    <th className="p-2.5">Required Role</th>
                    <th className="p-2.5">Task Type</th>
                    <th className="p-2.5">Completion Source</th>
                    <th className="p-2.5">Completion Key</th>
                    <th className="p-2.5">Section Key</th>
                    <th className="p-2.5 pr-4 text-center">Stage Gate</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredRecipes.map((r) => {
                    const isSection = r.completionSource === 'SECTION'
                    const isEvent = r.completionSource === 'EVENT'
                    return (
                      <tr key={r.id} className="hover:bg-muted/20">
                        <td className="p-2.5 pl-4 font-mono font-bold text-muted-foreground">{r.stepOrder}</td>
                        <td className="p-2.5 font-mono text-xs font-semibold text-foreground">
                          {r.groupCode}
                        </td>
                        <td className="p-2.5 font-mono font-bold text-primary">{r.stepKey}</td>
                        <td className="p-2.5 font-medium">{r.requiredRole}</td>
                        <td className="p-2.5">
                          <Badge variant="outline" className="text-xs font-mono uppercase">
                            {r.taskType}
                          </Badge>
                        </td>
                        <td className="p-2.5">
                          <Badge
                            className={`text-xs font-semibold ${
                              isSection
                                                              ? 'bg-brand-soft/15 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring/30'
                                                              : isEvent
                                                              ? 'bg-info-soft/15 text-info-soft-foreground dark:text-info-soft border-info-soft/30'
                                                              : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {r.completionSource}
                          </Badge>
                        </td>
                        <td className="p-2.5 font-mono text-xs text-muted-foreground">
                          {r.completionKey || '—'}
                        </td>
                        <td className="p-2.5 font-mono text-xs font-semibold text-success-700 dark:text-success-400">
                          {r.sectionKey || '—'}
                        </td>
                        <td className="p-2.5 pr-4 text-center">
                          {r.isBlocking ? (
                            <Badge className="bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30 text-xs">
                              GATE
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground opacity-50">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
