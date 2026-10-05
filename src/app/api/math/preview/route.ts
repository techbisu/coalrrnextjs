import { ok, badRequest, serverError, readJson } from '../../_lib'
import {
  CompensationInput, MoneyValue, MathPreviewAction, InvalidCalculationInputException,
} from '@/lib/engines'
import { CompensationCalculationService } from '@/modules/payrolls/services/CompensationCalculationService'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

const previewAction = new MathPreviewAction()
const compService = new CompensationCalculationService()

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['proposal.view', 'payroll.view', 'project.view'])
  if (!auth.success) return auth.response

  try {
    const body = await readJson<{
      land_value?: string
      asset_value?: string
      years_since_notification?: number
      multiplication_factor?: string
      acq_mode_id?: number
      is_s14_agreed?: boolean
    }>(req)
    if (!body) return badRequest('Invalid body')

    if (body.acq_mode_id) {
      const calc = compService.calculate({
        acq_mode_id: body.acq_mode_id,
        base_market_value: body.land_value ?? '0',
        asset_value: body.asset_value ?? '0',
        share_acres: 1.0,
        multiplication_factor: body.multiplication_factor ?? '1.0000',
        years_since_notification: body.years_since_notification ?? 0,
        is_s14_agreed: body.is_s14_agreed ?? false,
      })

      return ok({
        solatium: calc.solatium_amount.toString(),
        escalation: calc.escalation_amount.toString(),
        total: calc.total_award.toString(),
        breakdown: {
          base: calc.base_compensation.toString(),
          solatium: calc.solatium_amount.toString(),
          escalation: calc.escalation_amount.toString(),
        },
        formula: calc.formula_snapshot,
      })
    }

    // Construct validates at construction time (per spec §4.2.2)
    const input = new CompensationInput({
      land_value: MoneyValue.from(body.land_value ?? '0'),
      asset_value: MoneyValue.from(body.asset_value ?? '0'),
      years_since_notification: body.years_since_notification ?? 0,
      multiplication_factor: body.multiplication_factor ?? '1.0000',
    })
    const result = previewAction.preview(input)
    return ok(result)
  } catch (e) {
    if (e instanceof InvalidCalculationInputException) {
      return badRequest(e.message)
    }
    return serverError('Math preview failed', e instanceof Error ? e.message : String(e))
  }
}
