/**
 * Compensation Payroll Module Configuration.
 *
 * Single source of truth for compensation payroll business constants.
 */

export const compensationPayrollConfig = {
  // Statutory award publication website URL
  awardWebsiteUrl: process.env.AWARD_WEBSITE_URL || 'https://www.easterncoal.nic.in/land-awards',

  // Statutory claim window (days) after award publication
  claimWindowDays: 60,
} as const

export type CompensationPayrollConfig = typeof compensationPayrollConfig
