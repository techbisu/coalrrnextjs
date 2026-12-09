import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

export const MODE_META: Record<number, { label: string; labelKey?: string; checklistCode: string; color: string }> = {
  [ACQ_MODE_ID.CBA]:             { label: 'CBA (A&D) Act, 1957',      labelKey: 'mode.cba',      checklistCode: 'CL-1.1', color: 'border-destructive bg-destructive-soft text-destructive-soft-foreground' },
  [ACQ_MODE_ID.DIRECT_PURCHASE]: { label: 'Direct Purchase / Tenancy',    labelKey: 'mode.dp',       checklistCode: 'CL-1.2', color: 'border-warning bg-warning-soft text-warning-soft-foreground' },
  [ACQ_MODE_ID.RFCTLARR]:        { label: 'RFCTLARR Act, 2013', checklistCode: 'CL-1.3', labelKey: 'mode.rfctlarr', color: 'border-info bg-info-soft text-info-soft-foreground' },
  [ACQ_MODE_ID.LEASE_TENANCY]:   { label: 'Draft Project Expansion',     labelKey: 'mode.draft',    checklistCode: 'CL-1.4', color: 'border-success bg-success-soft text-success-soft-foreground' },
}

export const MODES: number[] = [ACQ_MODE_ID.DIRECT_PURCHASE, ACQ_MODE_ID.CBA, ACQ_MODE_ID.RFCTLARR, ACQ_MODE_ID.LEASE_TENANCY]
export const STANDARD_ACQ_MODES: number[] = [ACQ_MODE_ID.DIRECT_PURCHASE, ACQ_MODE_ID.CBA, ACQ_MODE_ID.RFCTLARR]

export const ANNEXURE_META: Record<'A' | 'B' | 'C', { label: string; color: string; desc: string }> = {
  A: { label: 'A', color: 'border-success bg-success-soft text-success-soft-foreground', desc: 'Fresh / Unencumbered (P = 0)' },
  B: { label: 'B', color: 'border-destructive bg-destructive-soft text-destructive-soft-foreground', desc: 'Prior Purchases Excluded (P > 0)' },
  C: { label: 'C', color: 'border-info bg-info-soft text-info-soft-foreground', desc: 'Operative Net Schedule (Available Area)' },
}

export const LAND_TYPE_COLOR: Record<string, string> = {
  Forest:    'border-destructive bg-destructive-soft text-destructive-soft-foreground',
  Govt:      'border-success bg-success-soft text-success-soft-foreground',
  Patta:     'border-success bg-success-soft text-success-soft-foreground',
  Tenancy:   'border-success bg-success-soft text-success-soft-foreground',
  Debottar:  'border-warning bg-warning-soft text-warning-soft-foreground',
}

export interface ScheduleListItem {
  id: string
  schedule_code: string
  project_id: string
  projectName: string
  ecl_proj_cd: string | null
  acq_mode_id: number
  state: string
  proposal_title: string
  description: string
  total_area_acres: string
  notification_date: string | null
  itemSummary: { total: number; annexure_a: number; annexure_b: number; annexure_c: number }
  entry_ts: string
  proposed_by: string
  proposed_by_role: string
  area_office: string
  mine_cd: string
  adjacent_colliery: string
  adjacent_collieries?: string[]
}

export interface LandTypeBreakdownItem {
  primary_name: string
  primary_area: number
  use_purpose?: string
  sub_types: Array<{
    sub_name: string
    area_to_acquire: number
  }>
}

export interface ScheduleItem {
  id: string
  plot_id: string
  plot_number: string
  opt_plot_number?: string
  mouza: string
  jl_no?: string
  khata_no?: string
  khatian_no?: string
  total_ror_area: number
  previously_purchased_area?: number
  available_area?: number
  to_be_acquired_area: number
  land_type: string
  land_types_breakdown?: LandTypeBreakdownItem[]
  area_acres: string
  annexure_tag: 'A' | 'B' | 'C'
  annexure_state?: 'A' | 'B' | 'C'
  is_active: boolean
}
export interface ModeChecklistPayload {
  checklistCode: string
  items: Array<{ key: string; label: string; required: boolean; status: string }>
}

export interface ScheduleDetail {
  id: string
  schedule_code: string
  project_state_lgd: string
  projectMouzas: string[]
  project_id: string
  projectName: string
  projectBudgetCeiling: string
  projectLandLimit: string
  projectEmploymentQuota: string
  employment_proposed_count?: number
  acq_mode_id: number
  state: string
  overall_status?: string
  proposal_title: string
  description: string
  total_area_acres: string
  notification_date: string | null
  mode_specific_checklist: string
  /** True when the unit office has explicitly locked the plot schedule via the Lock button. */
  plots_locked: boolean
  items: ScheduleItem[]
  entry_ts: string
  proposed_by: string
  proposed_by_role: string
  area_office: string
  mine_cd: string
  adjacent_colliery?: string
  adjacent_collieries?: string[]
  adjacent_collieries_raw?: string[]
  rate_tenancy_with_emp?: number | string
  rate_tenancy_no_emp?: number | string
  rate_tenancy_land_with_emp?: number | string
  rate_tenancy_land_no_emp?: number | string
  rate_govt_land?: number | string
  rate_forest_land?: number | string
  has_debottar_land?: boolean
  has_tribal_land?: boolean
  has_forest_land?: boolean
  has_disputed_land?: boolean
  has_formal_negotiation?: boolean
}
