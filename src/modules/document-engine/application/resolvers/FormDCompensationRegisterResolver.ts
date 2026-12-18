import Decimal from 'decimal.js'
import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import {
  FormDBatchContext,
  FormDClaimPlotProjection,
  FormDClaimProjection,
  FormDPlotScheduleProjection,
  FormDShareRegisterProjection,
  IDocumentQueryService,
} from '../queries/IDocumentQueryService'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { parseTimestamp } from '@/shared/utils/epoch'
import {
  formatDOB,
  formatFixedNumber,
  formatINR,
  maskBankAccount,
  maskPan,
} from '@/lib/utils/formatters'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { FORM_D_CONFIG } from '@/core/config/document-engine.config'
import { Money } from '@/domain/value-objects/Money'

/**
 * FormDCompensationRegisterResolver — Statutory Form-D Compensation & R&R Register Resolver
 *
 * Implements Statutory Compensation & R&R Register aligned with Form-D-Template.docx:
 * - Consumes IDocumentQueryService.getFormDContext via constructor DI (zero direct Prisma calls)
 * - Emits all 25 exact Form-D-Template.docx placeholder keys + 5 signature placeholder keys
 * - Supports context.form_data overrides for user-entered Form-D grant/payment fields
 * - Uses Money / Decimal for all monetary and acreage arithmetic (apply-math-precision)
 * - Reuses shared formatDOB, formatINR, formatFixedNumber, maskPan, maskBankAccount, getDisplayPlotNo
 */
export class FormDCompensationRegisterResolver implements IDocumentResolver {
  constructor(private readonly queryService?: IDocumentQueryService) {}

  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    if (!this.queryService) {
      throw new Error('QueryService not injected into FormDCompensationRegisterResolver')
    }

    const rawContext = context && typeof context === 'object' ? context : {}
    const nestedFormData =
      rawContext.form_data && typeof rawContext.form_data === 'object'
        ? (rawContext.form_data as Record<string, any>)
        : {}
    const formData: Record<string, any> = { ...rawContext, ...nestedFormData }
    const cleanId = String(applicationId || '').trim()

    try {
      const batch = await this.queryService.getFormDContext(cleanId)

      if (!batch) {
        return this.buildEmptyResult(FORM_D_CONFIG.notFoundStatus, cleanId, formData)
      }

      return this.buildResolvedResult(batch, cleanId, formData)
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : FORM_D_CONFIG.errorMessageFallback
      console.error('Error resolving FormDCompensationRegisterResolver:', errorMessage)
      return this.buildEmptyResult(FORM_D_CONFIG.errorStatus, cleanId, formData, errorMessage)
    }
  }

  private buildResolvedResult(
    batch: FormDBatchContext,
    cleanId: string,
    formData: Record<string, any>
  ): DocumentResolverResult {
    const {
      ledger,
      order,
      payroll,
      rnrLines,
      proposal,
      claimsById,
      ownersById,
      plotSchedulesByKey,
      mouzasByLgd,
      shareRegistersById,
    } = batch

    const orderLines = order?.order_line ?? []
    const allPayrollLines = payroll?.compensation_payroll_line ?? []
    const orderPayrollLineIds = new Set(
      orderLines.map((ol) => ol.payroll_line_id).filter(Boolean)
    )
    const matchedOrderPayrollLines =
      orderPayrollLineIds.size > 0
        ? allPayrollLines.filter((pl) => orderPayrollLineIds.has(pl.id))
        : []
    const payrollLines =
      matchedOrderPayrollLines.length > 0 ? matchedOrderPayrollLines : allPayrollLines

    const claimsList = Object.values(claimsById)
    const primaryOrderLine = orderLines[0] ?? null
    const primaryPayrollLine = payrollLines[0] ?? null
    const primaryClaim: FormDClaimProjection | null =
      (primaryOrderLine?.claim_id ? claimsById[primaryOrderLine.claim_id] : null) ??
      (primaryOrderLine?.share_register?.claim_id
        ? claimsById[primaryOrderLine.share_register.claim_id]
        : null) ??
      (primaryPayrollLine?.claim_id ? claimsById[primaryPayrollLine.claim_id] : null) ??
      claimsList[0] ??
      null

    const primaryOwnerId =
      order?.owner_id ??
      primaryOrderLine?.share_register?.owner_id ??
      primaryOrderLine?.share_register?.khatian_share?.owner_id ??
      primaryPayrollLine?.owner_id ??
      primaryClaim?.owner_id ??
      rnrLines[0]?.owner_id ??
      null
    const primaryOwner =
      (primaryOwnerId ? ownersById[primaryOwnerId] : null) ??
      Object.values(ownersById)[0] ??
      null

    // Project, Colliery, Area details (real schema columns only)
    const projectName =
      this.pickNonEmpty(
        formData.ProjectName,
        proposal?.project?.proj_nm,
        proposal?.proj_cd,
        payroll?.proj_cd
      ) ?? FORM_D_CONFIG.emptyRefLabel

    const areaName =
      this.pickNonEmpty(formData.AreaName, proposal?.area?.area_en, proposal?.area_cd) ??
      FORM_D_CONFIG.emptyRefLabel

    const collieryName =
      this.pickNonEmpty(
        formData.CollieryName,
        proposal?.mine?.mine_en,
        proposal?.mine_cd,
        projectName !== FORM_D_CONFIG.emptyRefLabel ? projectName : null
      ) ?? FORM_D_CONFIG.emptyRefLabel

    // Award No & Dates (zero new Date() fallbacks)
    const awardNo =
      this.pickNonEmpty(
        formData.AwardNo,
        payroll?.award_no,
        order?.order_no,
        payroll?.payroll_code,
        primaryClaim?.claim_code,
        proposal?.proposal_no,
        cleanId
      ) ?? FORM_D_CONFIG.emptyRefLabel

    const awardDateStr = this.formatDateField(
      payroll?.entry_ts ?? order?.executed_ts ?? ledger?.paid_at ?? null,
      FORM_D_CONFIG.emptyRefLabel
    )
    const paymentDateStr = this.formatDateField(
      ledger?.paid_at ?? order?.executed_ts ?? null,
      FORM_D_CONFIG.emptyRefLabel
    )

    const computedAwardNoAndDate =
      awardNo !== FORM_D_CONFIG.emptyRefLabel && awardDateStr !== FORM_D_CONFIG.emptyRefLabel
        ? `${awardNo} dt. ${awardDateStr}`
        : awardNo !== FORM_D_CONFIG.emptyRefLabel
          ? awardNo
          : awardDateStr
    const awardNoAndDate = this.pickNonEmpty(formData.AwardNoAndDate) ?? computedAwardNoAndDate

    // Payee, Recorded Landowner & Masked PAN
    const awardeeName =
      this.pickNonEmpty(
        formData.AwardeeName,
        formData.PayeeName,
        ledger?.payee_name,
        primaryOwner?.full_name,
        primaryClaim?.claimant_name,
        primaryPayrollLine?.landowner_name,
        rnrLines[0]?.payee_name
      ) ?? FORM_D_CONFIG.notAvailableLabel

    const recordedOwnerNames = new Set<string>()
    for (const o of Object.values(ownersById)) {
      if (o.full_name?.trim()) recordedOwnerNames.add(o.full_name.trim())
    }
    for (const pl of payrollLines) {
      const ownerName = pl.owner_id ? ownersById[pl.owner_id]?.full_name : null
      const name = this.pickNonEmpty(ownerName, pl.landowner_name)
      if (name) recordedOwnerNames.add(name)
    }
    for (const cl of claimsList) {
      if (cl.claimant_name?.trim()) recordedOwnerNames.add(cl.claimant_name.trim())
    }
    const recordedLandOwner =
      this.pickNonEmpty(formData.RecordedLandOwner) ??
      (recordedOwnerNames.size > 0
        ? Array.from(recordedOwnerNames).join(', ')
        : awardeeName)

    const rawPanLast4 = this.pickNonEmpty(
      order?.payee_pan_last4,
      primaryOwner?.pan_last4,
      primaryPayrollLine?.payee_pan_last4,
      rnrLines[0]?.payee_pan_last4
    )
    const payeePan = rawPanLast4 ? maskPan(rawPanLast4) : FORM_D_CONFIG.emptyRefLabel

    // Bank Details: order.bank_details_enc (IdentityCryptoService.decrypt) -> claims.form_i_claim real columns
    const resolvedBank = this.resolveBankDetails(order?.bank_details_enc ?? null, primaryClaim)

    // Deduplicate all known plot schedules for fallback resolution & area calculations
    const dedupSchedules = this.deduplicateSchedules(plotSchedulesByKey)

    // Accumulators using Money & Decimal (apply-math-precision)
    let totalLandComp = Money.zero()
    let totalAssetComp = Money.zero()
    let totalSolatium = Money.zero()
    let totalEscalation = Money.zero()
    let totalMonetaryInLieu = Money.zero()
    let totalOtherRnr = Money.zero()
    let totalGross = Money.zero()

    let totalApprovedAcres = new Decimal(0)
    let totalPurchasedAcres = new Decimal(0)

    const mouzaNames = new Set<string>()
    const plotNumbers = new Set<string>()
    const otherDetailLabels = new Set<string>()

    const registerRows: Array<Record<string, string>> = []
    const plotsRows: Array<Record<string, string>> = []

    // 1. Aggregate R&R lines (M7) first so line_kind grants are itemized cleanly
    const rnrAgg = this.aggregateRnrLines(rnrLines)

    if (payrollLines.length > 0) {
      for (let idx = 0; idx < payrollLines.length; idx++) {
        const line = payrollLines[idx]
        const matchingOrderLine =
          orderLines.find(
            (ol) =>
              ol.payroll_line_id === line.id ||
              (line.share_reg_id && ol.share_reg_id === line.share_reg_id)
          ) ?? null
        const shareReg: FormDShareRegisterProjection | null =
          matchingOrderLine?.share_register ??
          (line.share_reg_id ? shareRegistersById?.[line.share_reg_id] ?? null : null)
        const lineClaim =
          (line.claim_id ? claimsById[line.claim_id] : null) ??
          (shareReg?.claim_id ? claimsById[shareReg.claim_id] : null)
        const claimPlot = this.findMatchingClaimPlot(
          lineClaim,
          line.form_i_claim_plot_id,
          line.share_reg_id,
          shareReg?.schedule_id,
          line.plot_no
        )
        const schedule = this.findSchedule(
          plotSchedulesByKey,
          shareReg?.schedule_id ?? claimPlot?.plot_schedule_id,
          shareReg?.plot_id ?? claimPlot?.plot_id,
          line.plot_no ?? claimPlot?.plot_no
        )

        const plotNo = this.resolveDisplayPlotNo(
          schedule,
          line.plot_no ?? claimPlot?.plot_no ?? line.plot_reference,
          claimPlot?.khatian_type,
          line.mouza_lgd
        )
        const mouzaName =
          this.pickNonEmpty(
            schedule?.mouza?.mouza_en,
            line.mouza_lgd ? mouzasByLgd?.[line.mouza_lgd]?.mouza_en : null
          ) ?? FORM_D_CONFIG.emptyRefLabel

        if (plotNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(plotNo)
        if (mouzaName !== FORM_D_CONFIG.emptyRefLabel) mouzaNames.add(mouzaName)

        const rowPurchased = this.toDecimal(
          line.own_share_acres > 0
            ? line.own_share_acres
            : claimPlot?.own_share_acres ??
                shareReg?.khatian_share?.share_acres ??
                schedule?.total_poss_area ??
                schedule?.to_be_acquired_area ??
                0
        )
        const rowApproved = this.toDecimal(
          schedule?.to_be_acquired_area ?? claimPlot?.total_ror_area ?? rowPurchased.toNumber()
        )
        totalApprovedAcres = totalApprovedAcres.plus(rowApproved)
        totalPurchasedAcres = totalPurchasedAcres.plus(rowPurchased)

        const lVal = this.toMoney(line.land_value)
        const aVal = this.toMoney(line.asset_value)
        const solVal =
          line.solatium_amount != null
            ? this.toMoney(line.solatium_amount)
            : this.multiplyMoney(lVal, FORM_D_CONFIG.solatiumMultiplierDefault)
        const escVal = this.toMoney(line.escalation_amount)
        const computedLineAward = lVal.add(aVal).add(solVal).add(escVal)
        const lineAward = line.total_award > 0 ? this.toMoney(line.total_award) : computedLineAward

        const isMonetaryInLieu = Boolean(line.monetary_in_lieu)
        const monVal = isMonetaryInLieu
          ? Money.fromINR(FORM_D_CONFIG.monetaryInLieuDefaultAmount)
          : Money.zero()

        totalLandComp = totalLandComp.add(lVal)
        totalAssetComp = totalAssetComp.add(aVal)
        totalSolatium = totalSolatium.add(solVal)
        totalEscalation = totalEscalation.add(escVal)
        totalMonetaryInLieu = totalMonetaryInLieu.add(monVal)
        totalGross = totalGross.add(lineAward).add(monVal)

        const rowOtherAmount = solVal.add(escVal)
        const rowOtherDetails = solVal.isPositive()
          ? escVal.isPositive()
            ? FORM_D_CONFIG.otherPaymentLabels.solatiumAndAddlComp
            : FORM_D_CONFIG.otherPaymentLabels.solatiumOnly
          : FORM_D_CONFIG.notAvailableLabel
        if (rowOtherDetails !== FORM_D_CONFIG.notAvailableLabel) {
          otherDetailLabels.add(rowOtherDetails)
        }

        const rowOwnerName =
          this.pickNonEmpty(
            line.owner_id ? ownersById[line.owner_id]?.full_name : null,
            line.landowner_name,
            shareReg?.owner_id ? ownersById[shareReg.owner_id]?.full_name : null,
            lineClaim?.claimant_name,
            awardeeName
          ) ?? FORM_D_CONFIG.notAvailableLabel

        const rowTotalPaid = lineAward.add(monVal)
        const rowPayDate = paymentDateStr

        registerRows.push({
          award_no_date: awardNoAndDate,
          awardee_name: rowOwnerName,
          mouza: mouzaName,
          plot_no: plotNo,
          approved_area: formatFixedNumber(rowApproved.toNumber(), FORM_D_CONFIG.areaDecimals),
          possessed_area: formatFixedNumber(rowPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
          recorded_landowner: rowOwnerName,
          land_comp_amount: formatINR(lVal.toDecimal().toFixed(2)),
          land_comp_payment_date: lVal.isPositive() ? rowPayDate : FORM_D_CONFIG.emptyRefLabel,
          asset_comp_amount: formatINR(aVal.toDecimal().toFixed(2)),
          asset_comp_payment_date: aVal.isPositive() ? rowPayDate : FORM_D_CONFIG.emptyRefLabel,
          monetary_lieu_amount: formatINR(monVal.toDecimal().toFixed(2)),
          monetary_lieu_payment_date: isMonetaryInLieu ? rowPayDate : FORM_D_CONFIG.emptyRefLabel,
          subsistence_grant_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          subsistence_grant_payment_date: FORM_D_CONFIG.emptyRefLabel,
          transportation_cost_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          transportation_cost_payment_date: FORM_D_CONFIG.emptyRefLabel,
          cattle_shed_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          cattle_shed_payment_date: FORM_D_CONFIG.emptyRefLabel,
          artisan_grant_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          artisan_grant_payment_date: FORM_D_CONFIG.emptyRefLabel,
          other_payment_details: rowOtherDetails,
          other_payment_amount: formatINR(rowOtherAmount.toDecimal().toFixed(2)),
          other_payment_date: rowOtherAmount.isPositive() ? rowPayDate : FORM_D_CONFIG.emptyRefLabel,
          total_compensation_paid: formatINR(rowTotalPaid.toDecimal().toFixed(2)),
        })

        plotsRows.push({
          sl_no: String(idx + 1),
          plot_no: plotNo,
          mouza: mouzaName,
          area_acres: formatFixedNumber(rowPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
          land_value: formatINR(lVal.toDecimal().toFixed(2)),
          solatium: formatINR(solVal.toDecimal().toFixed(2)),
          total_amount: formatINR(rowTotalPaid.toDecimal().toFixed(2)),
        })
      }
    } else if (orderLines.length > 0) {
      const hasRnrLines = rnrLines.length > 0
      const landLines = orderLines.filter(
        (ol) =>
          ol.covers_land ||
          !FORM_D_CONFIG.rnrSourceModules.includes(String(ol.source_module || '')) ||
          !hasRnrLines
      )

      for (let idx = 0; idx < landLines.length; idx++) {
        const line = landLines[idx]
        const sr = line.share_register
        const lineClaim =
          (line.claim_id ? claimsById[line.claim_id] : null) ??
          (sr?.claim_id ? claimsById[sr.claim_id] : null)
        const claimPlot = this.findMatchingClaimPlot(
          lineClaim,
          null,
          line.share_reg_id,
          sr?.schedule_id,
          null
        )
        const schedule = this.findSchedule(
          plotSchedulesByKey,
          sr?.schedule_id ?? claimPlot?.plot_schedule_id,
          sr?.plot_id ?? claimPlot?.plot_id,
          claimPlot?.plot_no
        )

        const plotNo = this.resolveDisplayPlotNo(
          schedule,
          claimPlot?.plot_no ?? schedule?.plot_no ?? sr?.plot_id ?? null,
          claimPlot?.khatian_type
        )
        const mouzaName = schedule?.mouza?.mouza_en ?? FORM_D_CONFIG.emptyRefLabel

        if (plotNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(plotNo)
        if (mouzaName !== FORM_D_CONFIG.emptyRefLabel) mouzaNames.add(mouzaName)

        const rowPurchased = this.toDecimal(
          sr?.khatian_share?.share_acres ??
            claimPlot?.own_share_acres ??
            schedule?.total_poss_area ??
            schedule?.to_be_acquired_area ??
            0
        )
        const rowApproved = this.toDecimal(
          schedule?.to_be_acquired_area ?? claimPlot?.total_ror_area ?? rowPurchased.toNumber()
        )
        totalApprovedAcres = totalApprovedAcres.plus(rowApproved)
        totalPurchasedAcres = totalPurchasedAcres.plus(rowPurchased)

        const lineAmt = this.toMoney(line.amount > 0 ? line.amount : order?.total_amount ?? 0)
        const isMonetaryInLieu = Boolean(line.monetary_in_lieu)

        let lVal = Money.zero()
        let solVal = Money.zero()
        let monVal = Money.zero()
        let otherLineVal = Money.zero()

        if (line.covers_land) {
          const split = this.splitLandAndSolatium(lineAmt)
          lVal = split.land
          solVal = split.solatium
          if (isMonetaryInLieu) {
            monVal = lineAmt
          }
        } else if (isMonetaryInLieu) {
          monVal = lineAmt
        } else {
          otherLineVal = lineAmt
        }

        totalLandComp = totalLandComp.add(lVal)
        totalSolatium = totalSolatium.add(solVal)
        totalMonetaryInLieu = totalMonetaryInLieu.add(monVal)
        totalOtherRnr = totalOtherRnr.add(otherLineVal)
        totalGross = totalGross.add(lineAmt)

        const rowOtherAmount = solVal.add(otherLineVal)
        const rowOtherDetails = solVal.isPositive()
          ? FORM_D_CONFIG.otherPaymentLabels.solatiumOnly
          : otherLineVal.isPositive()
            ? FORM_D_CONFIG.otherPaymentLabels.rnrEntitlements
            : FORM_D_CONFIG.notAvailableLabel
        if (rowOtherDetails !== FORM_D_CONFIG.notAvailableLabel) {
          otherDetailLabels.add(rowOtherDetails)
        }

        const rowOwnerName =
          this.pickNonEmpty(
            sr?.owner_id ? ownersById[sr.owner_id]?.full_name : null,
            sr?.khatian_share?.owner_id
              ? ownersById[sr.khatian_share.owner_id]?.full_name
              : null,
            lineClaim?.claimant_name,
            awardeeName
          ) ?? FORM_D_CONFIG.notAvailableLabel

        registerRows.push({
          award_no_date: awardNoAndDate,
          awardee_name: rowOwnerName,
          mouza: mouzaName,
          plot_no: plotNo,
          approved_area: formatFixedNumber(rowApproved.toNumber(), FORM_D_CONFIG.areaDecimals),
          possessed_area: formatFixedNumber(rowPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
          recorded_landowner: rowOwnerName,
          land_comp_amount: formatINR(lVal.toDecimal().toFixed(2)),
          land_comp_payment_date: lVal.isPositive() ? paymentDateStr : FORM_D_CONFIG.emptyRefLabel,
          asset_comp_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          asset_comp_payment_date: FORM_D_CONFIG.emptyRefLabel,
          monetary_lieu_amount: formatINR(monVal.toDecimal().toFixed(2)),
          monetary_lieu_payment_date: isMonetaryInLieu
            ? paymentDateStr
            : FORM_D_CONFIG.emptyRefLabel,
          subsistence_grant_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          subsistence_grant_payment_date: FORM_D_CONFIG.emptyRefLabel,
          transportation_cost_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          transportation_cost_payment_date: FORM_D_CONFIG.emptyRefLabel,
          cattle_shed_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          cattle_shed_payment_date: FORM_D_CONFIG.emptyRefLabel,
          artisan_grant_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          artisan_grant_payment_date: FORM_D_CONFIG.emptyRefLabel,
          other_payment_details: rowOtherDetails,
          other_payment_amount: formatINR(rowOtherAmount.toDecimal().toFixed(2)),
          other_payment_date: rowOtherAmount.isPositive()
            ? paymentDateStr
            : FORM_D_CONFIG.emptyRefLabel,
          total_compensation_paid: formatINR(lineAmt.toDecimal().toFixed(2)),
        })

        plotsRows.push({
          sl_no: String(idx + 1),
          plot_no: plotNo,
          mouza: mouzaName,
          area_acres: formatFixedNumber(rowPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
          land_value: formatINR(lVal.toDecimal().toFixed(2)),
          solatium: formatINR(solVal.toDecimal().toFixed(2)),
          total_amount: formatINR(lineAmt.toDecimal().toFixed(2)),
        })
      }
    } else {
      // Aggregate from order / ledger / schedules / claims without fabricating fake plot/amount defaults
      const landAmt = this.toMoney(order?.amount_land ?? ledger?.amount_land ?? 0)
      const rnrAmt = this.toMoney(order?.amount_rnr ?? ledger?.amount_rnr ?? 0)

      if (landAmt.isPositive()) {
        const split = this.splitLandAndSolatium(landAmt)
        totalLandComp = split.land
        totalSolatium = split.solatium
        totalGross = totalGross.add(landAmt)
        otherDetailLabels.add(FORM_D_CONFIG.otherPaymentLabels.solatiumOnly)
      }

      if (rnrLines.length === 0 && rnrAmt.isPositive()) {
        totalOtherRnr = totalOtherRnr.add(rnrAmt)
        totalGross = totalGross.add(rnrAmt)
        otherDetailLabels.add(FORM_D_CONFIG.otherPaymentLabels.rnrEntitlements)
      }

      for (const ps of dedupSchedules) {
        const pNo = this.resolveDisplayPlotNo(ps, ps.plot_no)
        const mName = ps.mouza?.mouza_en ?? FORM_D_CONFIG.emptyRefLabel
        if (pNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(pNo)
        if (mName !== FORM_D_CONFIG.emptyRefLabel) mouzaNames.add(mName)

        const psApproved = this.toDecimal(ps.to_be_acquired_area)
        const psPurchased = this.toDecimal(ps.total_poss_area ?? ps.to_be_acquired_area)
        totalApprovedAcres = totalApprovedAcres.plus(psApproved)
        totalPurchasedAcres = totalPurchasedAcres.plus(psPurchased)

        plotsRows.push({
          sl_no: String(plotsRows.length + 1),
          plot_no: pNo,
          mouza: mName,
          area_acres: formatFixedNumber(psPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
          land_value:
            dedupSchedules.length === 1
              ? formatINR(totalLandComp.toDecimal().toFixed(2))
              : FORM_D_CONFIG.zeroCurrencyLabel,
          solatium:
            dedupSchedules.length === 1
              ? formatINR(totalSolatium.toDecimal().toFixed(2))
              : FORM_D_CONFIG.zeroCurrencyLabel,
          total_amount:
            dedupSchedules.length === 1
              ? formatINR(landAmt.add(rnrAmt).toDecimal().toFixed(2))
              : FORM_D_CONFIG.zeroCurrencyLabel,
        })
      }

      if (dedupSchedules.length === 0 && primaryClaim?.form_i_claim_plot?.length) {
        for (const cp of primaryClaim.form_i_claim_plot) {
          const pNo = cp.plot_no
            ? getDisplayPlotNo(cp.plot_no, null, null, cp.khatian_type)
            : FORM_D_CONFIG.emptyRefLabel
          if (pNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(pNo)
          const cpPurchased = this.toDecimal(cp.own_share_acres)
          const cpApproved = this.toDecimal(cp.total_ror_area ?? cp.own_share_acres)
          totalApprovedAcres = totalApprovedAcres.plus(cpApproved)
          totalPurchasedAcres = totalPurchasedAcres.plus(cpPurchased)

          plotsRows.push({
            sl_no: String(plotsRows.length + 1),
            plot_no: pNo,
            mouza: FORM_D_CONFIG.emptyRefLabel,
            area_acres: formatFixedNumber(cpPurchased.toNumber(), FORM_D_CONFIG.areaDecimals),
            land_value: FORM_D_CONFIG.zeroCurrencyLabel,
            solatium: FORM_D_CONFIG.zeroCurrencyLabel,
            total_amount: FORM_D_CONFIG.zeroCurrencyLabel,
          })
        }
      }
    }

    // 2. Merge itemized R&R grants (rnr.payroll_line) into component totals
    totalAssetComp = totalAssetComp.add(rnrAgg.asset)
    totalMonetaryInLieu = totalMonetaryInLieu.add(rnrAgg.employment)
    const totalSubsistence = rnrAgg.subsistence
    const totalTransportation = rnrAgg.transportation
    const totalCattleShed = rnrAgg.cattleShed
    const totalArtisanGrant = rnrAgg.artisan
    totalOtherRnr = totalOtherRnr.add(rnrAgg.other)
    totalGross = totalGross
      .add(rnrAgg.asset)
      .add(rnrAgg.employment)
      .add(totalSubsistence)
      .add(totalTransportation)
      .add(totalCattleShed)
      .add(totalArtisanGrant)
      .add(rnrAgg.other)

    for (const desc of rnrAgg.otherDescriptions) {
      otherDetailLabels.add(desc)
    }

    // Supplement mouza/plot numbers from schedules/rnrLines if still empty
    if (plotNumbers.size === 0) {
      for (const ps of dedupSchedules) {
        const pNo = this.resolveDisplayPlotNo(ps, ps.plot_no)
        if (pNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(pNo)
      }
      for (const rl of rnrLines) {
        if (rl.plot_no?.trim()) {
          const pNo = getDisplayPlotNo(rl.plot_no.trim())
          if (pNo !== FORM_D_CONFIG.emptyRefLabel) plotNumbers.add(pNo)
        }
      }
    }
    if (mouzaNames.size === 0) {
      for (const ps of dedupSchedules) {
        if (ps.mouza?.mouza_en?.trim()) mouzaNames.add(ps.mouza.mouza_en.trim())
      }
    }

    if (totalApprovedAcres.isZero()) {
      if (dedupSchedules.length > 0) {
        for (const ps of dedupSchedules) {
          totalApprovedAcres = totalApprovedAcres.plus(this.toDecimal(ps.to_be_acquired_area))
        }
      } else if (proposal?.tot_aprv_area != null) {
        totalApprovedAcres = this.toDecimal(proposal.tot_aprv_area)
      }
    }
    if (totalPurchasedAcres.isZero()) {
      if (dedupSchedules.length > 0) {
        for (const ps of dedupSchedules) {
          totalPurchasedAcres = totalPurchasedAcres.plus(
            this.toDecimal(ps.total_poss_area ?? ps.to_be_acquired_area)
          )
        }
      } else if (primaryClaim?.own_share_acres != null && primaryClaim.own_share_acres > 0) {
        totalPurchasedAcres = this.toDecimal(primaryClaim.own_share_acres)
      } else if (proposal?.tot_acq_area != null) {
        totalPurchasedAcres = this.toDecimal(proposal.tot_acq_area)
      }
    }

    const resolvedMouzaName =
      this.pickNonEmpty(formData.MouzaName) ??
      (mouzaNames.size > 0 ? Array.from(mouzaNames).join(', ') : FORM_D_CONFIG.emptyRefLabel)
    const resolvedPlotNo =
      this.pickNonEmpty(formData.PlotNo) ??
      (plotNumbers.size > 0 ? Array.from(plotNumbers).join(', ') : FORM_D_CONFIG.emptyRefLabel)
    const resolvedApprovedArea =
      this.pickNonEmpty(formData.ApprovedArea) ??
      formatFixedNumber(totalApprovedAcres.toNumber(), FORM_D_CONFIG.areaDecimals)
    const resolvedPurchasedArea =
      this.pickNonEmpty(formData.PurchasedArea) ??
      formatFixedNumber(totalPurchasedAcres.toNumber(), FORM_D_CONFIG.areaDecimals)

    const computedOtherAmount = totalSolatium.add(totalEscalation).add(totalOtherRnr)
    const computedOtherDetails =
      otherDetailLabels.size > 0
        ? Array.from(otherDetailLabels).join('; ')
        : computedOtherAmount.isPositive()
          ? FORM_D_CONFIG.otherPaymentLabels.rnrEntitlements
          : FORM_D_CONFIG.notAvailableLabel

    // If aggregate branch had order/ledger/rnrLines without line-level rows, emit 1 summary register row
    if (
      registerRows.length === 0 &&
      (order || ledger || totalGross.isPositive() || rnrLines.length > 0)
    ) {
      registerRows.push({
        award_no_date: awardNoAndDate,
        awardee_name: awardeeName,
        mouza: resolvedMouzaName,
        plot_no: resolvedPlotNo,
        approved_area: resolvedApprovedArea,
        possessed_area: resolvedPurchasedArea,
        recorded_landowner: recordedLandOwner,
        land_comp_amount: formatINR(totalLandComp.toDecimal().toFixed(2)),
        land_comp_payment_date: totalLandComp.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        asset_comp_amount: formatINR(totalAssetComp.toDecimal().toFixed(2)),
        asset_comp_payment_date: totalAssetComp.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        monetary_lieu_amount: formatINR(totalMonetaryInLieu.toDecimal().toFixed(2)),
        monetary_lieu_payment_date: totalMonetaryInLieu.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        subsistence_grant_amount: formatINR(totalSubsistence.toDecimal().toFixed(2)),
        subsistence_grant_payment_date: totalSubsistence.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        transportation_cost_amount: formatINR(totalTransportation.toDecimal().toFixed(2)),
        transportation_cost_payment_date: totalTransportation.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        cattle_shed_amount: formatINR(totalCattleShed.toDecimal().toFixed(2)),
        cattle_shed_payment_date: totalCattleShed.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        artisan_grant_amount: formatINR(totalArtisanGrant.toDecimal().toFixed(2)),
        artisan_grant_payment_date: totalArtisanGrant.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        other_payment_details: computedOtherDetails,
        other_payment_amount: formatINR(computedOtherAmount.toDecimal().toFixed(2)),
        other_payment_date: computedOtherAmount.isPositive()
          ? paymentDateStr
          : FORM_D_CONFIG.emptyRefLabel,
        total_compensation_paid: formatINR(totalGross.toDecimal().toFixed(2)),
      })
    }

    // 3. Apply context.form_data overrides cleanly on all 25 template columns
    const landCompResolved = this.resolveAmountAndDate(
      totalLandComp,
      paymentDateStr,
      formData.LandCompensationAmount,
      formData.LandCompensationPaymentDate
    )
    const assetCompResolved = this.resolveAmountAndDate(
      totalAssetComp,
      paymentDateStr,
      formData.AssetCompensationAmount,
      formData.AssetCompensationPaymentDate
    )
    const empCompResolved = this.resolveAmountAndDate(
      totalMonetaryInLieu,
      paymentDateStr,
      formData.EmploymentCompensationAmount,
      formData.EmploymentCompensationPaymentDate
    )
    const subsistenceResolved = this.resolveAmountAndDate(
      totalSubsistence,
      paymentDateStr,
      formData.SubsistenceGrantAmount,
      formData.SubsistenceGrantPaymentDate
    )
    const transportResolved = this.resolveAmountAndDate(
      totalTransportation,
      paymentDateStr,
      formData.TransportationCostAmount,
      formData.TransportationCostPaymentDate
    )
    const cattleShedResolved = this.resolveAmountAndDate(
      totalCattleShed,
      paymentDateStr,
      formData.CattleShedGrantAmount,
      formData.CattleShedGrantPaymentDate
    )
    const artisanResolved = this.resolveAmountAndDate(
      totalArtisanGrant,
      paymentDateStr,
      formData.ArtisanGrantAmount,
      formData.ArtisanGrantPaymentDate
    )
    const otherResolved = this.resolveAmountAndDate(
      computedOtherAmount,
      paymentDateStr,
      formData.OtherPaymentAmount,
      formData.OtherPaymentDate
    )
    const otherDetailsResolved =
      this.pickNonEmpty(formData.OtherPaymentDetails) ?? computedOtherDetails

    const finalGrossMoney = landCompResolved.money
      .add(assetCompResolved.money)
      .add(empCompResolved.money)
      .add(subsistenceResolved.money)
      .add(transportResolved.money)
      .add(cattleShedResolved.money)
      .add(artisanResolved.money)
      .add(otherResolved.money)

    const resolvedTotalPaidStr = this.pickNonEmpty(formData.TotalCompensationPaid)
      ? this.formatCurrencyOverride(formData.TotalCompensationPaid)
      : formatINR(finalGrossMoney.toDecimal().toFixed(2))

    const rtgsUtr =
      this.pickNonEmpty(ledger?.rtgs_utr_reference, order?.rtgs_urn) ??
      FORM_D_CONFIG.emptyRefLabel
    const ledgerHash = this.pickNonEmpty(ledger?.row_hash) ?? FORM_D_CONFIG.emptyRefLabel
    const idempotencyKey =
      this.pickNonEmpty(ledger?.idempotency_key) ?? FORM_D_CONFIG.emptyRefLabel
    const resolvedStatus =
      this.pickNonEmpty(order?.status, ledger?.state, payroll?.state) ??
      FORM_D_CONFIG.reconciledStatus

    return {
      fields: {
        // 25 exact Form-D-Template.docx placeholder keys
        AwardNoAndDate: awardNoAndDate,
        AwardeeName: awardeeName,
        MouzaName: resolvedMouzaName,
        PlotNo: resolvedPlotNo,
        ApprovedArea: resolvedApprovedArea,
        PurchasedArea: resolvedPurchasedArea,
        RecordedLandOwner: recordedLandOwner,
        LandCompensationAmount: landCompResolved.amountStr,
        LandCompensationPaymentDate: landCompResolved.dateStr,
        AssetCompensationAmount: assetCompResolved.amountStr,
        AssetCompensationPaymentDate: assetCompResolved.dateStr,
        EmploymentCompensationAmount: empCompResolved.amountStr,
        EmploymentCompensationPaymentDate: empCompResolved.dateStr,
        SubsistenceGrantAmount: subsistenceResolved.amountStr,
        SubsistenceGrantPaymentDate: subsistenceResolved.dateStr,
        TransportationCostAmount: transportResolved.amountStr,
        TransportationCostPaymentDate: transportResolved.dateStr,
        CattleShedGrantAmount: cattleShedResolved.amountStr,
        CattleShedGrantPaymentDate: cattleShedResolved.dateStr,
        ArtisanGrantAmount: artisanResolved.amountStr,
        ArtisanGrantPaymentDate: artisanResolved.dateStr,
        OtherPaymentDetails: otherDetailsResolved,
        OtherPaymentAmount: otherResolved.amountStr,
        OtherPaymentDate: otherResolved.dateStr,
        TotalCompensationPaid: resolvedTotalPaidStr,

        // 5 exact Form-D signature placeholders (populated by GenerateDocumentUseCase)
        SurveyorSignature: '',
        ManagerSignature: '',
        AgentSignature: '',
        AreaLandOfficerSignature: '',
        AreaFinanceManagerSignature: '',

        // Register & summary metadata fields
        RegisterTitle: FORM_D_CONFIG.registerTitle,
        AwardNo: awardNo,
        AwardDate: awardDateStr,
        ApplicationId: cleanId,
        ProposalId:
          proposal?.proposal_id ??
          order?.proposal_id ??
          ledger?.proposal_id ??
          payroll?.proposal_id ??
          FORM_D_CONFIG.emptyRefLabel,
        ProposalNo: proposal?.proposal_no ?? FORM_D_CONFIG.emptyRefLabel,
        ProjectName: projectName,
        CollieryName: collieryName,
        AreaName: areaName,
        PayeeName: awardeeName,
        PayeePan: payeePan,
        PayeeType:
          this.pickNonEmpty(order?.payee_type, ledger?.payee_type) ??
          FORM_D_CONFIG.defaultPayeeType,
        BankName: resolvedBank.bankName,
        BankAccountNo: resolvedBank.bankAccountNo,
        IfscCode: resolvedBank.ifscCode,

        // Currency breakdown summary fields
        LandValueRs: landCompResolved.amountStr,
        SolatiumRs: formatINR(totalSolatium.toDecimal().toFixed(2)),
        AdditionalCompRs: formatINR(totalEscalation.toDecimal().toFixed(2)),
        InterestRs: FORM_D_CONFIG.zeroCurrencyLabel,
        AssetCompRs: assetCompResolved.amountStr,
        MonetaryInLieuRs: empCompResolved.amountStr,
        SubsistenceGrantRs: subsistenceResolved.amountStr,
        TransportationCostRs: transportResolved.amountStr,
        CattleShedRs: cattleShedResolved.amountStr,
        ArtisanGrantRs: artisanResolved.amountStr,
        OtherPaymentRs: otherResolved.amountStr,
        GrossAmountRs: resolvedTotalPaidStr,
        DeductionsRs: FORM_D_CONFIG.zeroCurrencyLabel,
        NetPayableRs: resolvedTotalPaidStr,
        TotalPaidRs: resolvedTotalPaidStr,

        // Payment Status & Tracking
        PaymentStatus:
          this.pickNonEmpty(order?.status, ledger?.state, payroll?.state) ??
          FORM_D_CONFIG.executedStatus,
        DisbursementDate: paymentDateStr,
        PaymentDate: paymentDateStr,
        VoucherNo: rtgsUtr,
        TransactionRef: rtgsUtr,
        RtgsUtr: rtgsUtr,
        IdempotencyKey: idempotencyKey,
        LedgerHash: ledgerHash,
        Status: resolvedStatus,

        // Signatory role labels
        UnitSurveyor: FORM_D_CONFIG.defaultSignatoryLabels.surveyor,
        CollieryManager: FORM_D_CONFIG.defaultSignatoryLabels.manager,
        AgentProjectOfficer: FORM_D_CONFIG.defaultSignatoryLabels.agent,
        AreaLandOfficer: FORM_D_CONFIG.defaultSignatoryLabels.areaLandOfficer,
        AreaFinanceManager: FORM_D_CONFIG.defaultSignatoryLabels.areaFinanceManager,
      },
      tables: {
        CompensationRegisterTable: registerRows,
        PlotsTable: plotsRows,
      },
    }
  }

  private buildEmptyResult(
    status: string,
    cleanId: string,
    formData: Record<string, any>,
    errorMessage?: string
  ): DocumentResolverResult {
    const zeroArea = formatFixedNumber(0, FORM_D_CONFIG.areaDecimals)
    const zeroMoney = Money.zero()

    const landComp = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.LandCompensationAmount,
      formData.LandCompensationPaymentDate
    )
    const assetComp = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.AssetCompensationAmount,
      formData.AssetCompensationPaymentDate
    )
    const empComp = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.EmploymentCompensationAmount,
      formData.EmploymentCompensationPaymentDate
    )
    const subsistence = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.SubsistenceGrantAmount,
      formData.SubsistenceGrantPaymentDate
    )
    const transport = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.TransportationCostAmount,
      formData.TransportationCostPaymentDate
    )
    const cattleShed = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.CattleShedGrantAmount,
      formData.CattleShedGrantPaymentDate
    )
    const artisan = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.ArtisanGrantAmount,
      formData.ArtisanGrantPaymentDate
    )
    const other = this.resolveAmountAndDate(
      zeroMoney,
      FORM_D_CONFIG.emptyRefLabel,
      formData.OtherPaymentAmount,
      formData.OtherPaymentDate
    )

    const fields: Record<string, unknown> = {
      AwardNoAndDate:
        this.pickNonEmpty(formData.AwardNoAndDate) ?? FORM_D_CONFIG.emptyRefLabel,
      AwardeeName:
        this.pickNonEmpty(formData.AwardeeName, formData.PayeeName) ??
        FORM_D_CONFIG.notAvailableLabel,
      MouzaName: this.pickNonEmpty(formData.MouzaName) ?? FORM_D_CONFIG.emptyRefLabel,
      PlotNo: this.pickNonEmpty(formData.PlotNo) ?? FORM_D_CONFIG.emptyRefLabel,
      ApprovedArea: this.pickNonEmpty(formData.ApprovedArea) ?? zeroArea,
      PurchasedArea: this.pickNonEmpty(formData.PurchasedArea) ?? zeroArea,
      RecordedLandOwner:
        this.pickNonEmpty(formData.RecordedLandOwner) ?? FORM_D_CONFIG.notAvailableLabel,
      LandCompensationAmount: landComp.amountStr,
      LandCompensationPaymentDate: landComp.dateStr,
      AssetCompensationAmount: assetComp.amountStr,
      AssetCompensationPaymentDate: assetComp.dateStr,
      EmploymentCompensationAmount: empComp.amountStr,
      EmploymentCompensationPaymentDate: empComp.dateStr,
      SubsistenceGrantAmount: subsistence.amountStr,
      SubsistenceGrantPaymentDate: subsistence.dateStr,
      TransportationCostAmount: transport.amountStr,
      TransportationCostPaymentDate: transport.dateStr,
      CattleShedGrantAmount: cattleShed.amountStr,
      CattleShedGrantPaymentDate: cattleShed.dateStr,
      ArtisanGrantAmount: artisan.amountStr,
      ArtisanGrantPaymentDate: artisan.dateStr,
      OtherPaymentDetails:
        this.pickNonEmpty(formData.OtherPaymentDetails) ?? FORM_D_CONFIG.notAvailableLabel,
      OtherPaymentAmount: other.amountStr,
      OtherPaymentDate: other.dateStr,
      TotalCompensationPaid: this.pickNonEmpty(formData.TotalCompensationPaid)
        ? this.formatCurrencyOverride(formData.TotalCompensationPaid)
        : FORM_D_CONFIG.zeroCurrencyLabel,

      SurveyorSignature: '',
      ManagerSignature: '',
      AgentSignature: '',
      AreaLandOfficerSignature: '',
      AreaFinanceManagerSignature: '',

      RegisterTitle: FORM_D_CONFIG.registerTitle,
      AwardNo: cleanId || FORM_D_CONFIG.emptyRefLabel,
      AwardDate: FORM_D_CONFIG.emptyRefLabel,
      ApplicationId: cleanId,
      ProposalId: FORM_D_CONFIG.emptyRefLabel,
      ProposalNo: FORM_D_CONFIG.emptyRefLabel,
      ProjectName: FORM_D_CONFIG.emptyRefLabel,
      CollieryName: FORM_D_CONFIG.emptyRefLabel,
      AreaName: FORM_D_CONFIG.emptyRefLabel,
      PayeeName: FORM_D_CONFIG.notAvailableLabel,
      PayeePan: FORM_D_CONFIG.emptyRefLabel,
      PayeeType: FORM_D_CONFIG.defaultPayeeType,
      BankName: FORM_D_CONFIG.emptyRefLabel,
      BankAccountNo: FORM_D_CONFIG.emptyRefLabel,
      IfscCode: FORM_D_CONFIG.emptyRefLabel,
      LandValueRs: FORM_D_CONFIG.zeroCurrencyLabel,
      SolatiumRs: FORM_D_CONFIG.zeroCurrencyLabel,
      AdditionalCompRs: FORM_D_CONFIG.zeroCurrencyLabel,
      InterestRs: FORM_D_CONFIG.zeroCurrencyLabel,
      AssetCompRs: FORM_D_CONFIG.zeroCurrencyLabel,
      MonetaryInLieuRs: FORM_D_CONFIG.zeroCurrencyLabel,
      SubsistenceGrantRs: FORM_D_CONFIG.zeroCurrencyLabel,
      TransportationCostRs: FORM_D_CONFIG.zeroCurrencyLabel,
      CattleShedRs: FORM_D_CONFIG.zeroCurrencyLabel,
      ArtisanGrantRs: FORM_D_CONFIG.zeroCurrencyLabel,
      OtherPaymentRs: FORM_D_CONFIG.zeroCurrencyLabel,
      GrossAmountRs: FORM_D_CONFIG.zeroCurrencyLabel,
      DeductionsRs: FORM_D_CONFIG.zeroCurrencyLabel,
      NetPayableRs: FORM_D_CONFIG.zeroCurrencyLabel,
      TotalPaidRs: FORM_D_CONFIG.zeroCurrencyLabel,
      PaymentStatus: status,
      DisbursementDate: FORM_D_CONFIG.emptyRefLabel,
      PaymentDate: FORM_D_CONFIG.emptyRefLabel,
      VoucherNo: FORM_D_CONFIG.emptyRefLabel,
      TransactionRef: FORM_D_CONFIG.emptyRefLabel,
      RtgsUtr: FORM_D_CONFIG.emptyRefLabel,
      IdempotencyKey: FORM_D_CONFIG.emptyRefLabel,
      LedgerHash: FORM_D_CONFIG.emptyRefLabel,
      Status: status,
      UnitSurveyor: FORM_D_CONFIG.defaultSignatoryLabels.surveyor,
      CollieryManager: FORM_D_CONFIG.defaultSignatoryLabels.manager,
      AgentProjectOfficer: FORM_D_CONFIG.defaultSignatoryLabels.agent,
      AreaLandOfficer: FORM_D_CONFIG.defaultSignatoryLabels.areaLandOfficer,
      AreaFinanceManager: FORM_D_CONFIG.defaultSignatoryLabels.areaFinanceManager,
    }

    if (errorMessage) {
      fields.Error = errorMessage
    }

    return {
      fields,
      tables: {
        CompensationRegisterTable: [],
        PlotsTable: [],
      },
    }
  }

  private resolveBankDetails(
    encryptedToken: string | null,
    claim: FormDClaimProjection | null
  ): { bankName: string; bankAccountNo: string; ifscCode: string } {
    let bankName = this.pickNonEmpty(claim?.bank_name) ?? FORM_D_CONFIG.emptyRefLabel
    let rawAccountNo = this.pickNonEmpty(claim?.bank_account_number)
    let ifscCode = this.pickNonEmpty(claim?.bank_ifsc) ?? FORM_D_CONFIG.emptyRefLabel

    if (encryptedToken) {
      const decrypted = IdentityCryptoService.decrypt(encryptedToken)
      if (decrypted) {
        try {
          const parsed = JSON.parse(decrypted) as Record<string, unknown>
          bankName = this.pickNonEmpty(parsed.bank_name) ?? bankName
          rawAccountNo = this.pickNonEmpty(parsed.account_number, parsed.account_no) ?? rawAccountNo
          ifscCode = this.pickNonEmpty(parsed.ifsc, parsed.ifsc_code) ?? ifscCode
        } catch (err) {
          console.warn(
            '[FormDCompensationRegisterResolver] Invalid JSON payload in decrypted bank_details_enc:',
            err instanceof Error ? err.message : String(err)
          )
        }
      }
    }

    const bankAccountNo = rawAccountNo
      ? maskBankAccount(rawAccountNo)
      : FORM_D_CONFIG.emptyRefLabel

    return { bankName, bankAccountNo, ifscCode }
  }

  private aggregateRnrLines(rnrLines: FormDBatchContext['rnrLines']) {
    let subsistence = Money.zero()
    let transportation = Money.zero()
    let cattleShed = Money.zero()
    let artisan = Money.zero()
    let asset = Money.zero()
    let employment = Money.zero()
    let other = Money.zero()
    const otherDescriptions: string[] = []

    const kinds = FORM_D_CONFIG.rnrGrantLineKinds

    for (const rl of rnrLines) {
      const amt = this.toMoney(rl.amount)
      const kind = String(rl.line_kind || '').trim().toUpperCase()
      const assetClass = String(rl.asset_class || '').trim().toUpperCase()
      const effectiveKind = kind === 'GRANT' && assetClass ? assetClass : kind

      if (kinds.subsistence.includes(effectiveKind)) {
        subsistence = subsistence.add(amt)
      } else if (kinds.transportation.includes(effectiveKind)) {
        transportation = transportation.add(amt)
      } else if (kinds.cattleShed.includes(effectiveKind)) {
        cattleShed = cattleShed.add(amt)
      } else if (
        kinds.artisan.includes(effectiveKind) ||
        assetClass.includes('ARTISAN')
      ) {
        artisan = artisan.add(amt)
      } else if (kinds.employmentInLieu.includes(effectiveKind)) {
        employment = employment.add(amt)
      } else if (kinds.asset.includes(effectiveKind)) {
        asset = asset.add(amt)
      } else {
        other = other.add(amt)
        const desc = this.pickNonEmpty(rl.asset_description, rl.asset_class, rl.line_kind)
        if (desc && !otherDescriptions.includes(desc)) {
          otherDescriptions.push(desc)
        }
      }
    }

    return {
      subsistence,
      transportation,
      cattleShed,
      artisan,
      asset,
      employment,
      other,
      otherDescriptions,
    }
  }

  private deduplicateSchedules(
    plotSchedulesByKey: Record<string, FormDPlotScheduleProjection>
  ): FormDPlotScheduleProjection[] {
    const byId = new Map<string, FormDPlotScheduleProjection>()
    for (const ps of Object.values(plotSchedulesByKey)) {
      if (ps?.schedule_id && !byId.has(ps.schedule_id)) {
        byId.set(ps.schedule_id, ps)
      }
    }
    return Array.from(byId.values())
  }

  private findMatchingClaimPlot(
    claim: FormDClaimProjection | null,
    claimPlotId?: string | null,
    shareRegId?: string | null,
    scheduleId?: string | null,
    plotNo?: string | null
  ): FormDClaimPlotProjection | null {
    const plots = claim?.form_i_claim_plot ?? []
    if (plots.length === 0) return null
    return (
      (claimPlotId ? plots.find((p) => p.id === claimPlotId) : undefined) ??
      (shareRegId ? plots.find((p) => p.share_reg_id === shareRegId) : undefined) ??
      (scheduleId ? plots.find((p) => p.plot_schedule_id === scheduleId) : undefined) ??
      (plotNo ? plots.find((p) => p.plot_no === plotNo) : undefined) ??
      plots[0] ??
      null
    )
  }

  private findSchedule(
    plotSchedulesByKey: Record<string, FormDPlotScheduleProjection>,
    scheduleId?: string | null,
    plotId?: string | null,
    plotNo?: string | null
  ): FormDPlotScheduleProjection | null {
    return (
      (scheduleId ? plotSchedulesByKey[`schedule:${scheduleId}`] : undefined) ??
      (plotId ? plotSchedulesByKey[`plot_id:${plotId}`] : undefined) ??
      (plotNo ? plotSchedulesByKey[`plot_no:${plotNo}`] : undefined) ??
      null
    )
  }

  private resolveDisplayPlotNo(
    schedule: FormDPlotScheduleProjection | null,
    rawPlotNo?: string | null,
    fallbackPlotTy?: string | null,
    fallbackMouzaLgd?: string | null
  ): string {
    if (schedule?.plot_number && /^(LR|RS|CS)\s/i.test(schedule.plot_number.trim())) {
      return schedule.plot_number.trim()
    }
    const candidate = this.pickNonEmpty(rawPlotNo, schedule?.plot_no, schedule?.plot_number)
    if (!candidate) return FORM_D_CONFIG.emptyRefLabel
    return getDisplayPlotNo(
      candidate,
      schedule?.state_lgd,
      schedule?.mouza_lgd ?? fallbackMouzaLgd,
      schedule?.plot_ty ?? fallbackPlotTy
    )
  }

  private resolveAmountAndDate(
    computedMoney: Money,
    defaultPaymentDateStr: string,
    overrideAmount: unknown,
    overrideDate: unknown
  ): { money: Money; amountStr: string; dateStr: string } {
    const rawOverrideAmount = this.pickNonEmpty(overrideAmount)
    let resolvedMoney = computedMoney
    let amountStr = formatINR(computedMoney.toDecimal().toFixed(2))

    if (rawOverrideAmount !== null) {
      const stripped = rawOverrideAmount.replace(/[₹,\s]/g, '')
      if (/^-?\d+(\.\d+)?$/.test(stripped)) {
        resolvedMoney = this.toMoney(stripped)
        amountStr = formatINR(resolvedMoney.toDecimal().toFixed(2))
      } else {
        amountStr = rawOverrideAmount
      }
    }

    const rawOverrideDate = this.pickNonEmpty(overrideDate)
    let dateStr: string
    if (rawOverrideDate !== null) {
      dateStr = this.formatDateOverride(rawOverrideDate)
    } else {
      dateStr = resolvedMoney.isPositive() ? defaultPaymentDateStr : FORM_D_CONFIG.emptyRefLabel
    }

    return { money: resolvedMoney, amountStr, dateStr }
  }

  private formatCurrencyOverride(val: unknown): string {
    const s = this.pickNonEmpty(val)
    if (!s) return FORM_D_CONFIG.zeroCurrencyLabel
    const stripped = s.replace(/[₹,\s]/g, '')
    if (/^-?\d+(\.\d+)?$/.test(stripped)) {
      return formatINR(this.toMoney(stripped).toDecimal().toFixed(2))
    }
    return s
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

  private toMoney(val: unknown): Money {
    if (val === null || val === undefined || val === '') return Money.zero()
    const parsed = Money.tryCreate(typeof val === 'number' ? val : String(val))
    if (parsed.isSuccess && parsed.value) {
      return Money.fromDecimal(
        parsed.value.amount.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN)
      )
    }
    return Money.zero()
  }

  private multiplyMoney(money: Money, factor: number): Money {
    return Money.fromDecimal(
      money.amount.times(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN)
    )
  }

  private splitLandAndSolatium(totalLandAward: Money): { land: Money; solatium: Money } {
    const divisor = new Decimal(1).plus(FORM_D_CONFIG.solatiumMultiplierDefault)
    const land = Money.fromDecimal(
      totalLandAward.amount.dividedBy(divisor).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN)
    )
    const solatium = totalLandAward.subtract(land)
    return { land, solatium }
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
