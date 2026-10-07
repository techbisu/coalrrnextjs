import Decimal from 'decimal.js'

export interface DashboardCounts {
  projectCount: number
  plotCount: number
  claimCount: number
  payrollCount: number
  ledgerEntryCount: number
  nomineePoolCount: number
  employmentAppCount: number
  openGrievanceCount: number
  pendingReviewCount: number
}

export interface DashboardAggregates {
  totalBudget: Decimal
  totalSpent: Decimal
  totalAcreage: Decimal
  totalAwardPending: Decimal
}

export interface DashboardDistributions {
  stateDistribution: Record<string, number>
  landTypeDistribution: Record<string, number>
}

export interface DashboardStats {
  counts: DashboardCounts
  aggregates: DashboardAggregates
  distributions: DashboardDistributions
  projects: any[]
  plots: any[]
  claims: any[]
  payrolls: any[]
  ledger_entries: any[]
  nomineePools: any[]
  employmentApps: any[]
  grievances: any[]
  reviewTasks: any[]
}

export interface IDashboardRepository {
  getSystemDashboardStats(): Promise<DashboardStats>
}
