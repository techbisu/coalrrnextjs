import Decimal from 'decimal.js'
import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import {
  FormXBatchContext,
  IDocumentQueryService,
} from '../queries/IDocumentQueryService'
import { FORM_X_CONFIG } from '@/core/config/document-engine.config'
import { formatDOB, formatFixedNumber } from '@/lib/utils/formatters'
import { parseTimestamp } from '@/shared/utils/epoch'

/**
 * FormXResolver — Statutory Form-X Prior Employments & Quota Certificate Resolver
 *
 * Implements CIL R&R Policy / ECL SOP (Circular No: ECL/CMD/LRE/GM/983; Dated 09.11.10) Form-X
 * aligned with Form-X-Template.docx:
 * - Consumes IDocumentQueryService.getFormXContext via constructor DI (zero direct Prisma calls)
 * - Emits all 13 exact Form-X-Template.docx data keys + 7 signature placeholder keys
 * - Supports context.form_data overrides for editable Form-X fields
 * - Reuses shared formatDOB, formatFixedNumber, and parseTimestamp helpers
 */
export class FormXResolver implements IDocumentResolver {
  constructor(private readonly queryService?: IDocumentQueryService) {}

  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    if (!this.queryService) {
      throw new Error('QueryService not injected into FormXResolver')
    }

    const rawContext = context && typeof context === 'object' ? context : {}
    const nestedFormData =
      rawContext.form_data && typeof rawContext.form_data === 'object'
        ? (rawContext.form_data as Record<string, any>)
        : {}
    const formData: Record<string, any> = { ...rawContext, ...nestedFormData }
    const cleanId = String(applicationId || '').trim()

    try {
      const batch = await this.queryService.getFormXContext(cleanId)

      if (!batch) {
        return this.buildEmptyResult(FORM_X_CONFIG.notFoundStatus, formData)
      }

      return this.buildResolvedResult(batch, formData)
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : FORM_X_CONFIG.errorMessageFallback
      console.error('Error resolving FormXResolver:', errorMessage)
      return this.buildEmptyResult(FORM_X_CONFIG.errorStatus, formData, errorMessage)
    }
  }

  private buildResolvedResult(
    batch: FormXBatchContext,
    formData: Record<string, any>
  ): DocumentResolverResult {
    const projectMines = batch.project?.project_mines ?? []
    const primaryMine =
      projectMines.find((pm) => pm.is_primary)?.mine ?? projectMines[0]?.mine ?? null

    const areaName =
      this.pickNonEmpty(
        formData.AreaName,
        batch.proposal?.area?.area_en,
        primaryMine?.area?.area_en,
        batch.proposal?.mine?.area?.area_en,
        batch.proposal?.area?.area_cd,
        primaryMine?.area?.area_cd
      ) ?? FORM_X_CONFIG.emptyRefLabel

    const projectName =
      this.pickNonEmpty(
        formData.ProjectName,
        batch.project?.proj_nm,
        batch.proposal?.mine?.mine_en,
        primaryMine?.mine_en,
        batch.project?.proj_cd,
        batch.proposal?.proj_cd
      ) ?? FORM_X_CONFIG.emptyRefLabel

    const employmentProposalRefNo =
      this.pickNonEmpty(
        formData.EmploymentProposalRefNo,
        batch.application?.application_code,
        batch.proposal?.proposal_no
      ) ?? FORM_X_CONFIG.emptyRefLabel

    const empDateOverride = this.pickNonEmpty(formData.EmploymentProposalDate)
    const employmentProposalDate = empDateOverride
      ? this.formatDateOverride(empDateOverride)
      : this.formatDateField(
          batch.application?.entry_ts ?? batch.proposal?.proposal_dt ?? null,
          FORM_X_CONFIG.emptyRefLabel
        )

    const formVData =
      batch.application?.form_v_data && typeof batch.application.form_v_data === 'object'
        ? (batch.application.form_v_data as Record<string, any>)
        : null
    const nomineeName =
      this.pickNonEmpty(
        formData.NomineeName,
        batch.application?.nominee_name,
        formVData?.NomineeName,
        formVData?.nominee_name
      ) ?? FORM_X_CONFIG.emptyRefLabel

    const approvedLandAreaDecimal = this.toDecimal(
      batch.projectApproval?.aprv_area ??
        batch.project?.total_approved_area ??
        batch.proposal?.tot_aprv_area ??
        0
    )
    const approvedLandArea = approvedLandAreaDecimal.toNumber()

    const approvedEmploymentCount = Number(
      batch.projectApproval?.emp_sanc ??
        batch.project?.total_emp_sanctioned ??
        (approvedLandAreaDecimal.gt(0)
          ? approvedLandAreaDecimal
              .dividedBy(FORM_X_CONFIG.acresPerEmploymentNorm)
              .floor()
              .toNumber()
          : 0)
    )

    const approvalReference =
      this.pickNonEmpty(
        formData.ApprovalReference,
        batch.projectApproval?.aprv_ref_no,
        batch.proposal?.cmd_admin_approval_ref,
        batch.proposal?.pr_scheme_ref_no
      ) ?? FORM_X_CONFIG.defaultApprovalReference

    const approvalDateOverride = this.pickNonEmpty(formData.ApprovalDate)
    const approvalDate = approvalDateOverride
      ? this.formatDateOverride(approvalDateOverride)
      : this.formatDateField(
          batch.projectApproval?.aprv_dt ?? null,
          FORM_X_CONFIG.emptyRefLabel
        )

    const dbAlreadyOffered = Math.max(
      Number(batch.jobConsumedCount ?? 0),
      Number(batch.project?.total_emp_completed ?? 0)
    )
    const employmentsAlreadyOffered = this.parseOptionalNumber(
      formData.EmploymentsAlreadyOffered,
      dbAlreadyOffered
    )

    const dbSerialNo = batch.application?.job_serial_no ?? employmentsAlreadyOffered + 1
    const currentEmploymentSerialNo = this.parseOptionalNumber(
      formData.CurrentEmploymentSerialNo,
      dbSerialNo
    )

    const remainingEmploymentCount = Math.max(
      0,
      approvedEmploymentCount - employmentsAlreadyOffered - 1
    )

    const remarks =
      this.pickNonEmpty(formData.Remarks) ?? FORM_X_CONFIG.defaultRemarks

    return {
      fields: {
        AreaName: areaName,
        ProjectName: projectName,
        EmploymentProposalRefNo: employmentProposalRefNo,
        EmploymentProposalDate: employmentProposalDate,
        NomineeName: nomineeName,
        ApprovedLandArea: formatFixedNumber(approvedLandArea, FORM_X_CONFIG.areaDecimals),
        ApprovedEmploymentCount: String(approvedEmploymentCount),
        ApprovalReference: approvalReference,
        ApprovalDate: approvalDate,
        EmploymentsAlreadyOffered: String(employmentsAlreadyOffered),
        CurrentEmploymentSerialNo: String(currentEmploymentSerialNo),
        RemainingEmploymentCount: String(remainingEmploymentCount),
        Remarks: remarks,
        LandClerkSignature: '',
        SurveyorSignature: '',
        ManagerSignature: '',
        AgentSignature: '',
        AreaLandOfficerSignature: '',
        AreaPersonnelManagerSignature: '',
        AMPCDESignature: '',
        Status: FORM_X_CONFIG.resolvedStatus,
      },
      tables: {},
    }
  }

  private buildEmptyResult(
    status: string,
    formData: Record<string, any>,
    errorMessage?: string
  ): DocumentResolverResult {
    const empDateOverride = this.pickNonEmpty(formData.EmploymentProposalDate)
    const approvalDateOverride = this.pickNonEmpty(formData.ApprovalDate)

    const fields: Record<string, unknown> = {
      AreaName: this.pickNonEmpty(formData.AreaName) ?? FORM_X_CONFIG.emptyRefLabel,
      ProjectName: this.pickNonEmpty(formData.ProjectName) ?? FORM_X_CONFIG.emptyRefLabel,
      EmploymentProposalRefNo:
        this.pickNonEmpty(formData.EmploymentProposalRefNo) ?? FORM_X_CONFIG.emptyRefLabel,
      EmploymentProposalDate: empDateOverride
        ? this.formatDateOverride(empDateOverride)
        : FORM_X_CONFIG.emptyRefLabel,
      NomineeName: this.pickNonEmpty(formData.NomineeName) ?? FORM_X_CONFIG.emptyRefLabel,
      ApprovedLandArea: formatFixedNumber(0, FORM_X_CONFIG.areaDecimals),
      ApprovedEmploymentCount: String(0),
      ApprovalReference:
        this.pickNonEmpty(formData.ApprovalReference) ?? FORM_X_CONFIG.defaultApprovalReference,
      ApprovalDate: approvalDateOverride
        ? this.formatDateOverride(approvalDateOverride)
        : FORM_X_CONFIG.emptyRefLabel,
      EmploymentsAlreadyOffered: String(
        this.parseOptionalNumber(formData.EmploymentsAlreadyOffered, 0)
      ),
      CurrentEmploymentSerialNo: String(
        this.parseOptionalNumber(formData.CurrentEmploymentSerialNo, 0)
      ),
      RemainingEmploymentCount: String(0),
      Remarks: this.pickNonEmpty(formData.Remarks) ?? FORM_X_CONFIG.defaultRemarks,
      LandClerkSignature: '',
      SurveyorSignature: '',
      ManagerSignature: '',
      AgentSignature: '',
      AreaLandOfficerSignature: '',
      AreaPersonnelManagerSignature: '',
      AMPCDESignature: '',
      Status: status,
    }

    if (errorMessage) {
      fields.Error = errorMessage
    }

    return {
      fields,
      tables: {},
    }
  }

  private formatDateOverride(raw: string): string {
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
      return raw
    }
    return this.formatDateField(raw, raw)
  }

  private formatDateField(val: unknown, fallback: string): string {
    if (val === null || val === undefined || val === '' || val === 0 || val === BigInt(0)) {
      return fallback
    }
    const ms = parseTimestamp(val)
    if (ms == null || ms <= 0) return fallback
    return formatDOB(ms, fallback)
  }

  private parseOptionalNumber(val: unknown, fallback: number): number {
    if (val === null || val === undefined) return fallback
    const trimmed = String(val).trim()
    if (!trimmed) return fallback
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
  }

  private toDecimal(val: unknown): Decimal {
    if (val === null || val === undefined || val === '') return new Decimal(0)
    const str = String(val).trim()
    if (!/^-?\d+(\.\d+)?$/.test(str)) {
      return new Decimal(0)
    }
    const d = new Decimal(str)
    return d.isNaN() ? new Decimal(0) : d
  }

  private pickNonEmpty(...vals: unknown[]): string | null {
    for (const v of vals) {
      if (v !== undefined && v !== null) {
        const s = String(v).trim()
        if (s.length > 0) return s
      }
    }
    return null
  }
}
