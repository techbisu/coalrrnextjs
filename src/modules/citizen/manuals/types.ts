/**
 * Types for the Citizen Portal Application-Wise User Manual Documentation
 * Strictly isolated from internal enterprise documentation per DEC-3.
 */

export type CitizenManualSlug =
  | 'form-i-claims'
  | 'employment-nomination'
  | 'paf-census'
  | 'compensation-tracking'
  | 'grievances-objections'

export interface ManualStep {
  stepNumber: number | string
  title: string
  description: string
  bullets?: string[]
  tips?: string
  statutoryBadge?: string
}

export interface ManualTable {
  caption?: string
  headers: string[]
  rows: string[][]
}

export interface ManualCallout {
  type: 'info' | 'warning' | 'alert' | 'success'
  title: string
  message: string
  statutoryRef?: string
}

export interface ManualFaq {
  question: string
  answer: string
  statutoryRef?: string
}

export interface ManualSection {
  id: string
  title: string
  badge?: string
  lead?: string
  paragraphs?: string[]
  callout?: ManualCallout
  steps?: ManualStep[]
  tables?: ManualTable[]
  faq?: ManualFaq[]
}

export interface CitizenManualItem {
  id: CitizenManualSlug
  slug: CitizenManualSlug
  title: string
  shortTitle: string
  applicationCode: string
  badge: string
  statutoryRef: string
  description: string
  readTimeMinutes: number
  iconName: 'FileText' | 'Briefcase' | 'Users' | 'CreditCard' | 'HelpCircle'
  targetAudience: string
  quickHighlights: Array<{
    label: string
    value: string
    iconName?: string
  }>
  statutoryWarning?: {
    title: string
    content: string
    type: 'warning' | 'alert' | 'info'
    lawAct: string
  }
  tableOfContents: Array<{
    id: string
    title: string
    level?: number
  }>
  sections: ManualSection[]
}
