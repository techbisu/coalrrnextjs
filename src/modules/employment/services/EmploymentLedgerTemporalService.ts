import { db } from '@/lib/db'
import Decimal from 'decimal.js'

export interface FormIXTemporalStatus {
  proj_cd: string
  project_name: string
  total_project_area_acres: number
  consumed_acres: number
  remaining_acres: number
  consumption_percentage: number
  entries: Array<{
    entry_id: string
    payee_pan_hash: string | null
    nominee_pool_id: string | null
    employment_app_id: string | null
    area_delta_acres: number
    job_serial_code: string | null
    entry_ts: number
    entry_by: string
  }>
}

export interface FormXTemporalStatus {
  proj_cd: string
  project_name: string
  sanctioned_jobs: number
  consumed_jobs: number
  remaining_jobs: number
  quota_exhaustion_percentage: number
  quota_position_label: string
  allocated_serials: Array<{
    job_serial_no: number
    job_serial_code: string
    payee_pan_hash: string | null
    employment_app_id: string | null
    entry_ts: number
  }>
}

export interface ApplicationTemporalStatus {
  application_id: string
  application_code: string
  proj_cd: string
  form_ix: FormIXTemporalStatus
  form_x: FormXTemporalStatus
  is_appointed: boolean
  job_serial_code: string | null
  job_serial_no: number | null
  quota_position: string | null
}

/**
 * Employment Ledger Temporal Service (M10)
 *
 * Implements strict temporal derivation of Form-IX and Form-X against
 * disbursement.entitlement_ledger.
 *
 * Core architectural rule (M40 / C2):
 * - Quota consumed is DERIVED from entitlement_ledger COUNT(JOB_CONSUMED)
 * - Land consumed is DERIVED from entitlement_ledger SUM(AREA_CONSUMED)
 * - Zero stored counters, zero static snapshot hardcodes.
 */
export class EmploymentLedgerTemporalService {
  /**
   * Evaluates Form-IX (Land Area Consumed for Jobs) temporally for a project.
   */
  async getFormIXStatus(projCd: string, asOfTs?: number): Promise<FormIXTemporalStatus> {
    const proj = await db.project.findUnique({
      where: { projCd },
    })

    // P0-ADJACENT: Form-IX renders statutory land-area figures — a missing project
    // must fail closed, never fabricate a quota/area (BR-21/24 fallback purge).
    if (!proj) {
      throw new Error(`EmploymentLedgerTemporalService: project ${projCd} not found — refusing to render Form-IX with fabricated area`)
    }

    // Model fields are camelCase (@map to snake_case columns): totalApprovedArea /
    // totalAcquiredArea — the prior snake_case access (`total_area` / `area_aquired`)
    // never matched, so Form-IX rendered a fabricated 100.0 even for live projects.
    const totalProjectAreaRaw = proj.totalApprovedArea ?? proj.totalAcquiredArea
    if (totalProjectAreaRaw == null) {
      throw new Error(`EmploymentLedgerTemporalService: project ${projCd} has no approved/acquired area — Form-IX statutory area undefined`)
    }
    const totalProjectArea = Number(totalProjectAreaRaw)
    const asOfEpoch = asOfTs ?? Math.floor(Date.now() / 1000)

    // Query temporal ledger rows
    const rows = await db.$queryRawUnsafe<
      Array<{
        entry_id: string
        payee_pan_hash: string | null
        nominee_pool_id: string | null
        employment_app_id: string | null
        area_delta_acres: string | number
        job_serial_code: string | null
        entry_ts: bigint | number
        entry_by: string
      }>
    >(
      `SELECT entry_id, payee_pan_hash, nominee_pool_id, employment_app_id,
              area_delta_acres, job_serial_code, entry_ts, entry_by
       FROM disbursement.entitlement_ledger
       WHERE proj_cd = $1
         AND delta_type = 'AREA_CONSUMED'
         AND entry_ts <= $2
       ORDER BY entry_ts DESC`,
      projCd,
      asOfEpoch
    )

    let totalConsumed = new Decimal(0)
    const entries = rows.map((r) => {
      const acres = new Decimal(r.area_delta_acres ? String(r.area_delta_acres) : '0')
      totalConsumed = totalConsumed.plus(acres)
      return {
        entry_id: r.entry_id,
        payee_pan_hash: r.payee_pan_hash,
        nominee_pool_id: r.nominee_pool_id,
        employment_app_id: r.employment_app_id,
        area_delta_acres: acres.toNumber(),
        job_serial_code: r.job_serial_code,
        entry_ts: Number(r.entry_ts),
        entry_by: r.entry_by,
      }
    })

    const consumedAcres = totalConsumed.toNumber()
    const remainingAcres = Math.max(0, new Decimal(totalProjectArea).minus(totalConsumed).toNumber())
    const consumptionPct = totalProjectArea > 0
      ? Math.min(100, (consumedAcres / totalProjectArea) * 100)
      : 0

    return {
      proj_cd: projCd,
      project_name: proj?.projNm || projCd,
      total_project_area_acres: totalProjectArea,
      consumed_acres: consumedAcres,
      remaining_acres: remainingAcres,
      consumption_percentage: Math.round(consumptionPct * 100) / 100,
      entries,
    }
  }

  /**
   * Evaluates Form-X (Employment Quota & Serials) temporally for a project.
   */
  async getFormXStatus(projCd: string, asOfTs?: number): Promise<FormXTemporalStatus> {
    const proj = await db.project.findUnique({
      where: { projCd },
    })

    // P0-ADJACENT: Form-X renders the statutory sanctioned-jobs quota — never fabricate it.
    if (!proj) {
      throw new Error(`EmploymentLedgerTemporalService: project ${projCd} not found — refusing to render Form-X with a fabricated jobs quota`)
    }

    // camelCase model field (@map "total_emp_sanctioned"); prior snake_case access
    // never matched, so Form-X always rendered the fabricated 50-job quota.
    const sanctionedJobsRaw = proj.totalEmpSanctioned
    if (sanctionedJobsRaw == null) {
      throw new Error(`EmploymentLedgerTemporalService: project ${projCd} has no sanctioned employment count — Form-X statutory quota undefined`)
    }
    const sanctionedJobs = Number(sanctionedJobsRaw)
    const asOfEpoch = asOfTs ?? Math.floor(Date.now() / 1000)

    // Query temporal job consumption rows
    const rows = await db.$queryRawUnsafe<
      Array<{
        job_serial_no: number
        job_serial_code: string
        payee_pan_hash: string | null
        employment_app_id: string | null
        entry_ts: bigint | number
      }>
    >(
      `SELECT job_serial_no, job_serial_code, payee_pan_hash,
              employment_app_id, entry_ts
       FROM disbursement.entitlement_ledger
       WHERE proj_cd = $1
         AND delta_type = 'JOB_CONSUMED'
         AND entry_ts <= $2
       ORDER BY job_serial_no ASC`,
      projCd,
      asOfEpoch
    )

    const consumedJobs = rows.length
    const remainingJobs = Math.max(0, sanctionedJobs - consumedJobs)
    const pct = sanctionedJobs > 0
      ? Math.min(100, (consumedJobs / sanctionedJobs) * 100)
      : 0

    const allocatedSerials = rows.map((r) => ({
      job_serial_no: r.job_serial_no,
      job_serial_code: r.job_serial_code,
      payee_pan_hash: r.payee_pan_hash,
      employment_app_id: r.employment_app_id,
      entry_ts: Number(r.entry_ts),
    }))

    const quotaPositionLabel = `${consumedJobs} of ${sanctionedJobs} consumed (${remainingJobs} remaining)`

    return {
      proj_cd: projCd,
      project_name: proj?.projNm || projCd,
      sanctioned_jobs: sanctionedJobs,
      consumed_jobs: consumedJobs,
      remaining_jobs: remainingJobs,
      quota_exhaustion_percentage: Math.round(pct * 100) / 100,
      quota_position_label: quotaPositionLabel,
      allocated_serials: allocatedSerials,
    }
  }

  /**
   * Fetches full temporal Form-IX and Form-X status for a specific application.
   */
  async getApplicationTemporalStatus(applicationId: string): Promise<ApplicationTemporalStatus | null> {
    const app = await db.application.findUnique({
      where: { application_id: applicationId },
    })

    if (!app) return null

    const formIX = await this.getFormIXStatus(app.project_id)
    const formX = await this.getFormXStatus(app.project_id)

    const isAppointed = app.state === 'APPOINTED'
    let quotaPosition: string | null = null

    if (isAppointed && app.job_serial_no) {
      quotaPosition = `${app.job_serial_no} of ${formX.sanctioned_jobs}`
    } else {
      quotaPosition = `${formX.remaining_jobs} of ${formX.sanctioned_jobs} remaining`
    }

    return {
      application_id: app.application_id,
      application_code: app.application_code,
      proj_cd: app.project_id,
      form_ix: formIX,
      form_x: formX,
      is_appointed: isAppointed,
      job_serial_code: app.job_serial_code,
      job_serial_no: app.job_serial_no,
      quota_position: quotaPosition,
    }
  }
}

export const employmentLedgerTemporalService = new EmploymentLedgerTemporalService()
