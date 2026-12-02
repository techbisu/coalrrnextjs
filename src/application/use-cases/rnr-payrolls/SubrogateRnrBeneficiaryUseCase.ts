/**
 * src/application/use-cases/rnr-payrolls/SubrogateRnrBeneficiaryUseCase.ts
 *
 * Clean Architecture Use Case: HoF Demise Subrogation (R&R Manual §4.2, Edge 7.5).
 *
 * When a family head (HoF) dies before award, the R&R beneficiary is subrogated
 * to the surviving spouse/heir upon production of:
 *   - Death certificate of the deceased HoF
 *   - Notarized family consent affidavit nominating the surviving spouse/heir
 *
 * On subrogation:
 *   - Payee is updated to the surviving spouse/heir (name, PAN hash, bank details)
 *   - Entitlement is re-computed with Widow Vulnerability Top-up ₹50,000
 *   - Bank account / payee details are updated on all payroll lines for the PAF
 */
import { IUseCase } from '../../../core/interfaces/UseCase.interface'
import { Ok, Fail, Result } from '../../../core/result/Result'
import {
  IRnrPayrollRepository,
  RnrPayrollLineData,
} from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository'
import {
  RnrEntitlementCalculationService,
  PafFamilyCensusInput,
} from '../../../domain/services/rnr/RnrEntitlementCalculationService'
import { db } from '@/lib/db'

export interface SubrogateRnrBeneficiaryDto {
  payroll_id: string
  paf_id: string
  /** Document ID of the deceased HoF's death certificate. */
  death_cert_doc_id: string
  /** Document ID of the notarized family consent affidavit. */
  family_consent_affidavit_doc_id: string
  /** Surviving spouse/heir name. */
  new_payee_name: string
  /** Surviving spouse/heir PAN hash (SHA-256). */
  new_payee_pan_hash: string
  /** Surviving spouse/heir PAN last 4. */
  new_payee_pan_last4: string
  /** Actor performing the subrogation. */
  entry_by: string
}

export interface SubrogateRnrBeneficiaryResult {
  payroll_id: string
  paf_id: string
  subrogated_to: string
  subrogation_reason: 'HOF_DEMISE'
  widow_topup_applied: boolean
  widow_topup_amount: string
  lines_updated: number
  total_cash_entitlement: string
}

export class SubrogateRnrBeneficiaryUseCase
  implements IUseCase<SubrogateRnrBeneficiaryDto, SubrogateRnrBeneficiaryResult>
{
  constructor(private readonly rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(
    request: SubrogateRnrBeneficiaryDto
  ): Promise<Result<SubrogateRnrBeneficiaryResult>> {
    const {
      payroll_id,
      paf_id,
      death_cert_doc_id,
      family_consent_affidavit_doc_id,
      new_payee_name,
      new_payee_pan_hash,
      new_payee_pan_last4,
      entry_by,
    } = request

    // 1. Validate required inputs
    if (!payroll_id || payroll_id.trim() === '') {
      return Fail('validation.required: payroll_id is required')
    }
    if (!paf_id || paf_id.trim() === '') {
      return Fail('validation.required: paf_id is required')
    }
    if (!death_cert_doc_id || death_cert_doc_id.trim() === '') {
      return Fail('validation.required: death_cert_doc_id is required')
    }
    if (!family_consent_affidavit_doc_id || family_consent_affidavit_doc_id.trim() === '') {
      return Fail('validation.required: family_consent_affidavit_doc_id is required')
    }
    if (!new_payee_name || new_payee_name.trim() === '') {
      return Fail('validation.required: new_payee_name is required')
    }
    if (!new_payee_pan_hash || new_payee_pan_hash.length !== 64) {
      return Fail('validation.required: new_payee_pan_hash must be a 64-char SHA-256 hash')
    }
    if (!new_payee_pan_last4 || new_payee_pan_last4.length !== 4) {
      return Fail('validation.required: new_payee_pan_last4 must be 4 characters')
    }

    // 2. Verify death certificate document exists
    const deathCert = await db.document.findUnique({
      where: { id: death_cert_doc_id },
      select: { id: true, file_name: true, vaultable_type: true, vaultable_id: true },
    })
    if (!deathCert) {
      return Fail(`DOCUMENT_NOT_FOUND: Death certificate document '${death_cert_doc_id}' not found`)
    }

    // 3. Verify family consent affidavit document exists
    const consentAffidavit = await db.document.findUnique({
      where: { id: family_consent_affidavit_doc_id },
      select: { id: true, file_name: true, vaultable_type: true, vaultable_id: true },
    })
    if (!consentAffidavit) {
      return Fail(
        `DOCUMENT_NOT_FOUND: Family consent affidavit '${family_consent_affidavit_doc_id}' not found`
      )
    }

    // 4. Fetch the PAF family record
    const pafFamily = await db.paf_family.findUnique({
      where: { paf_id },
      include: { paf_asset: true },
    })
    if (!pafFamily) {
      return Fail(`PAF_NOT_FOUND: PAF family '${paf_id}' not found`)
    }

    // 5. Verify HoF is deceased (subrogation only applies on HOF_DEMISE)
    // The death certificate document serves as proof; we also check the family
    // is not already subrogated to avoid double subrogation.
    const alreadySubrogated =
      pafFamily.socioeconomic &&
      typeof pafFamily.socioeconomic === 'object' &&
      (pafFamily.socioeconomic as any).subrogated === true
    if (alreadySubrogated) {
      return Fail(
        `ALREADY_SUBROGATED: PAF family '${paf_id}' has already been subrogated. Duplicate subrogation is not permitted.`
      )
    }

    // 6. Build the subrogated family input for entitlement re-computation
    const subrogatedFamily: PafFamilyCensusInput = {
      paf_id: pafFamily.paf_id,
      proposal_id: pafFamily.proposal_id,
      proj_cd: pafFamily.proj_cd,
      family_head_name: new_payee_name,
      pan_hash: new_payee_pan_hash,
      pan_last4: new_payee_pan_last4,
      category: pafFamily.category,
      is_bpl: pafFamily.is_bpl,
      is_sc: pafFamily.sc_st_obc === 'SC',
      is_st: pafFamily.sc_st_obc === 'ST',
      sc_st_obc: pafFamily.sc_st_obc,
      is_female_headed: true, // Surviving spouse/heir is treated as female-headed widow
      has_disabled_member: pafFamily.has_disabled_member,
      socioeconomic: pafFamily.socioeconomic,
      is_displaced: pafFamily.census_state === 'LOCKED',
      housing_option: 'CASH_IN_LIEU',
      acq_mode_id: 'CBA', // Default; caller should override if RFCTLARR/DP
      is_subrogated: true,
      subrogation_reason: 'HOF_DEMISE',
      paf_assets: pafFamily.paf_asset.map((a) => ({
        asset_id: a.asset_id,
        asset_class: a.asset_class,
        asset_type: a.asset_type,
        description: a.description,
        quantity: a.quantity?.toString(),
        unit: a.unit,
        freeze_status: a.freeze_status,
        asset_state: a.asset_state,
      })),
    }

    // 7. Re-compute entitlements with widow top-up
    const entitlementPkg = RnrEntitlementCalculationService.calculateEntitlements(
      subrogatedFamily
    )
    const widowTopupItem = entitlementPkg.items.find((i) => i.code === 'WIDOW_TOPUP')
    const widowTopupApplied = Boolean(widowTopupItem)
    const widowTopupAmount = widowTopupItem?.amount.toFixed(2) ?? '0'

    // 8. Update paf_family: subrogate to surviving spouse/heir
    const updatedSocioeconomic = {
      ...((pafFamily.socioeconomic as Record<string, unknown>) || {}),
      subrogated: true,
      subrogation_reason: 'HOF_DEMISE',
      subrogated_to: new_payee_name,
      subrogated_by: entry_by,
      subrogated_at: new Date().toISOString(),
      death_cert_doc_id,
      family_consent_affidavit_doc_id,
    }

    await db.paf_family.update({
      where: { paf_id },
      data: {
        family_head_name: new_payee_name,
        pan_hash: new_payee_pan_hash,
        pan_last4: new_payee_pan_last4,
        is_female_headed: true,
        updt_by: entry_by,
        updt_ts: BigInt(Date.now()),
        socioeconomic: updatedSocioeconomic,
      },
    })

    // 9. Update all payroll lines for this PAF on this payroll with new payee details
    let linesUpdated = 0
    const existingLines = await this.rnrPayrollRepo.findLinesByPafId?.(payroll_id, paf_id)

    if (existingLines && existingLines.length > 0) {
      for (const line of existingLines) {
        await this.rnrPayrollRepo.updateLine(line.id, {
          payee_name: new_payee_name,
          payee_pan_hash: new_payee_pan_hash,
          payee_pan_last4: new_payee_pan_last4,
        })
        linesUpdated += 1
      }
    }

    // 10. Add widow top-up line if applicable and not already present
    if (widowTopupApplied) {
      const existingWidowLine = existingLines?.find(
        (l) => l.entitlement_type === 'Widow Vulnerability Top-up'
      )
      if (!existingWidowLine) {
        await this.rnrPayrollRepo.addLine({
          payroll_id,
          line_kind: 'VULNERABLE',
          paf_id,
          paf_asset_id: null,
          payee_name: new_payee_name,
          beneficiary_name: new_payee_name,
          payee_pan_hash: new_payee_pan_hash,
          payee_pan_last4: new_payee_pan_last4,
          payee_type: 'INDIVIDUAL',
          asset_description:
            'Widow vulnerability top-up grant of ₹50,000 for subrogated family head demise.',
          entitlement_type: 'Widow Vulnerability Top-up',
          quantity: '1',
          unit: 'grant',
          amount: widowTopupAmount,
          valuation_amount: widowTopupAmount,
          pwd_rate_reference: 'R&R Manual §4.2 — Widow Vulnerability Top-up ₹50,000',
          formula_snapshot: JSON.stringify({
            statutory_ref: 'R&R Manual §4.2 — Widow Vulnerability Top-up ₹50,000',
            entitlement_code: 'WIDOW_TOPUP',
            amount: widowTopupAmount,
          }),
          rate_snapshot: {
            statutory_ref: 'R&R Manual §4.2 — Widow Vulnerability Top-up ₹50,000',
            entitlement_code: 'WIDOW_TOPUP',
            amount: widowTopupAmount,
          },
          vulnerability_flag: 'FEMALE_HEADED',
          supersedes_id: null,
          paf_snapshot: {
            paf_id,
            family_head_name: new_payee_name,
            pan_last4: new_payee_pan_last4,
            category: pafFamily.category,
            census_state: 'SUBROGATED',
            subrogation_reason: 'HOF_DEMISE',
            subrogated_to: new_payee_name,
            subrogated_by: entry_by,
            subrogated_at: new Date().toISOString(),
            timestamp: new Date().toISOString(),
          },
        })
        linesUpdated += 1
      }
    }

    // 11. Recompute payroll totals
    await this.rnrPayrollRepo.recomputeTotal(payroll_id)

    return Ok({
      payroll_id,
      paf_id,
      subrogated_to: new_payee_name,
      subrogation_reason: 'HOF_DEMISE',
      widow_topup_applied: widowTopupApplied,
      widow_topup_amount: widowTopupAmount,
      lines_updated: linesUpdated,
      total_cash_entitlement: entitlementPkg.total_cash_entitlement.toFixed(2),
    })
  }
}
