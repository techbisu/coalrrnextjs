export type ViewKey =
  | 'dashboard'
  | 'project-master'   // M01
  | 'acquisition'      // M02
  | 'land-purchase-tally' // M02 Tally & Reconciliation
  | 'form-i-wizard'    // M03
  | 'payroll-builder'  // M04
  | 'possession'       // M05
  | 'paf-census'       // M06
  | 'rnr-asset'        // M07
  | 'disbursement'     // M08 Workspace
  | 'payment-ledger'   // M08 Ledger
  | 'nomination'       // M09
  | 'employment'       // M10 (ECL)
  | 'employment-wizard' // M10 (public portal)
  | 'resettlement-colony' // M10 Resettlement Colony// M10 (public portal)
  | 'workflow-inbox'
  | 'admin-settings'
  | 'admin-audit'
  | 'admin-users'
  | 'admin-roles'
  | 'admin-master'
  | 'admin-localization'

export interface NavItem {
  key: ViewKey
  label: string
  module: string
  icon: string
  description: string
  portals: Array<'ecl' | 'public'>
  requiredPermission?: string | readonly string[]
  section: 'overview' | 'modules' | 'admin'
}

/**
 * Domain groups for the horizontal menubar (shown when the sidebar is hidden).
 * Each group bundles lifecycle modules by domain; every entry is a ViewKey so a
 * group disappears automatically if the user lacks permission for all of its
 * modules (filtering is derived from NAV_ITEMS, never hardcoded).
 */
export interface NavGroup {
  key: string
  label: string
  description: string
  viewKeys: readonly ViewKey[]
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    key: 'land-acquisition',
    label: 'Land Acquisition',
    description: 'Project baseline and acquisition proposals',
    viewKeys: ['project-master', 'acquisition', 'land-purchase-tally'],
  },
  {
    key: 'citizen-census',
    label: 'Citizen & Census',
    description: 'Claims and PAF census',
    viewKeys: ['form-i-wizard', 'paf-census'],
  },
  {
    key: 'possession-payment',
    label: 'Possession & Payment',
    description: 'Handover, disbursement, and ledgers',
    viewKeys: ['possession', 'disbursement'],
  },
  {
    key: 'compensation-rr',
    label: 'Compensation & RR Payroll',
    description: 'Award calculation and R&R entitlements',
    viewKeys: ['payroll-builder', 'rnr-asset', 'resettlement-colony'],
  },
  {
    key: 'employment',
    label: 'Employment',
    description: 'Nominee pooling and job verification',
    viewKeys: ['nomination', 'employment', 'employment-wizard'],
  },
] as const

export const NAV_ITEMS: NavItem[] = [
  // Overview / Quick Access
  {
    key: 'dashboard',
    label: 'Dashboard',
    module: 'Core',
    icon: 'LayoutDashboard',
    description: 'Cross-module KPIs, SLA countdowns, and pending approvals',
    portals: ['ecl'],
    requiredPermission: 'dashboard.view',
    section: 'overview',
  },
  {
    key: 'workflow-inbox',
    label: 'Workflow Inbox',
    module: 'Core',
    icon: 'Inbox',
    description: 'Pending approvals and stage transitions across all modules',
    portals: ['ecl'],
    requiredPermission: ['workflow.view', 'tier.unit_office'],
    section: 'overview',
  },

  // Lifecycle Modules (M01 – M10 Sequential Order)
  {
    key: 'project-master',
    label: 'Project Master & GIS',
    module: 'M01',
    icon: 'Map',
    description: 'Locked baseline, statutory clearances, and GIS boundary',
    portals: ['ecl'],
    requiredPermission: 'project.view',
    section: 'modules',
  },
  {
    key: 'acquisition',
    label: 'Land Acquisition',
    module: 'M02',
    icon: 'ClipboardList',
    description: 'Plot acquisition proposals, CL-1 checklists, and vetting',
    portals: ['ecl'],
    requiredPermission: 'acquisition.view',
    section: 'modules',
  },
  {
    key: 'land-purchase-tally',
    label: 'Purchase Tally & Reconciliation',
    module: 'M02',
    icon: 'Table',
    description: 'Consolidated land purchase, compensation, disbursement & benefit tally (BR-53 SSoT)',
    portals: ['ecl'],
    requiredPermission: 'proposal.view',
    section: 'modules',
  },
  {
    key: 'form-i-wizard',
    label: 'Claims Registry',
    module: 'M03',
    icon: 'FileText',
    description: 'Landowner claim registry, inquiry records, and verification',
    portals: ['public', 'ecl'],
    requiredPermission: 'claim.view',
    section: 'modules',
  },
  {
    key: 'payroll-builder',
    label: 'Compensation Payroll',
    module: 'M04',
    icon: 'Calculator',
    description: 'Live Math Engine preview and batch award calculation',
    portals: ['ecl'],
    requiredPermission: 'payroll.view',
    section: 'modules',
  },
  {
    key: 'possession',
    label: 'Physical Possession',
    module: 'M05',
    icon: 'MapPin',
    description: 'Ground-truth handover, boundary survey, and Form-IV',
    portals: ['ecl'],
    section: 'modules',
  },
  {
    key: 'paf-census',
    label: 'PAF Census Register',
    module: 'M06',
    icon: 'Users',
    description: 'Project Affected Families census, photo IDs, and baseline freeze',
    portals: ['ecl'],
    requiredPermission: 'paf.view',
    section: 'modules',
  },
  {
    key: 'rnr-asset',
    label: 'R&R Asset Proposal',
    module: 'M07',
    icon: 'Home',
    description: 'Homestead, shifting, cattle shed, and subsistence grants',
    portals: ['ecl'],
    requiredPermission: 'rnr.view',
    section: 'modules',
  },
  {
    key: 'disbursement',
    label: 'Disbursement & Ledger',
    module: 'M08',
    icon: 'CreditCard',
    description: 'Payment orders, RTGS execution, Form-D ledger & bank reconciliation',
    portals: ['ecl'],
    requiredPermission: 'disbursement.view',
    section: 'modules',
  },
  {
    key: 'nomination',
    label: 'Nominee Package Deal',
    module: 'M09',
    icon: 'UserPlus',
    description: 'Form-A nomination and nominee pooling toward 2.00-acre quota',
    portals: ['public', 'ecl'],
    requiredPermission: 'nomination.view',
    section: 'modules',
  },
  {
    key: 'employment',
    label: 'Employment Verification',
    module: 'M10',
    icon: 'Briefcase',
    description: '2.00-acre nominee pooling gate, Form-IX/X quota vetting',
    portals: ['ecl'],
    requiredPermission: 'employment.view',
    section: 'modules',
  },
  {
    key: 'employment-wizard',
    label: 'Employment Application',
    module: 'M10',
    icon: 'Briefcase',
    description: 'Form-V/VI bio-data application wizard and status tracking',
    portals: ['public'],
    requiredPermission: 'employment.view',
    section: 'modules',
  },
  {
    key: 'resettlement-colony',
    label: 'Resettlement Colony',
    module: 'M10',
    icon: 'Home',
    description: 'Township master planning, residential plot matrix, and displaced PAF pairing',
    portals: ['ecl'],
    requiredPermission: 'rnr.view',
    section: 'modules',
  },

  // Administration
  {
    key: 'admin-settings',
    label: 'System Settings',
    module: 'Admin',
    icon: 'Settings',
    description: 'Platform configuration, feature switches, and environment parameters',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
  {
    key: 'admin-audit',
    label: 'Audit Logs',
    module: 'Admin',
    icon: 'ClipboardList',
    description: 'System-wide immutable audit trail and security compliance records',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
  {
    key: 'admin-users',
    label: 'User Directory',
    module: 'Admin',
    icon: 'Users',
    description: 'Staff directory, account credentials, and tenant assignment',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
  {
    key: 'admin-roles',
    label: 'Roles & Permissions',
    module: 'Admin',
    icon: 'ShieldCheck',
    description: 'RBAC authorization matrix and statutory approval limits',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
  {
    key: 'admin-master',
    label: 'Master Data',
    module: 'Admin',
    icon: 'Database',
    description: 'Revenue mouza catalogs, land classes, and statutory schedules',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
  {
    key: 'admin-localization',
    label: 'Localization Engine',
    module: 'Admin',
    icon: 'Globe',
    description: 'Multi-lingual translation catalogs and regional dialect dictionaries',
    portals: ['ecl'],
    requiredPermission: '*',
    section: 'admin',
  },
]
