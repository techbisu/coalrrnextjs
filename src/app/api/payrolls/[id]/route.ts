import { ok, badRequest, notFound, forbidden, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import {
  payrollQueryService,
  updatePayrollFactorUseCase,
  addPayrollLineUseCase,
  signAntiDuplicationCertUseCase,
  publishAwardUseCase,
} from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('payroll.view')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const result = await payrollQueryService.getPayrollById(id)

    if (result.isFailure) {
      if (String(result.error) === 'Payroll not found') return notFound('Payroll not found')
      return serverError('Failed to load payroll', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load payroll', e instanceof Error ? e.message : String(e))
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const body = await readJson<{
      action: 'add_line' | 'update_factor' | 'sign_antidup' | 'publish_award'
      landowner_name?: string
      plot_reference?: string
      land_value?: string | number
      asset_value?: string | number
      years_since_notification?: number
      multiplication_factor?: string
      // M4 Fields
      share_reg_id?: string
      owner_id?: string
      claim_id?: string
      form_i_claim_plot_id?: string
      payee_pan_hash?: string
      payee_pan_last4?: string
      payee_type?: any
      monetary_in_lieu?: boolean
      plot_no?: string
      khatian_no?: string
      mouza_lgd?: number
      own_share_acres?: number
      base_market_value?: number | string
      escalation_from?: string
      valuation_cert_file_ids?: string[]
      // Sign Anti-dup
      role?: any
      comments?: string
      signature_date?: string
      signed_by?: string
      // Publish Award
      published_by?: string
      website_url?: string
      newspaper_references?: string[]
      village_pasting_confirmed?: boolean
    }>(req)
    if (!body) return badRequest('Invalid body')

    // Action-scoped authorization BEFORE any business logic:
    // add_line/update_factor mutate the batch while drafting; sign/publish are
    // statutory acts with their own dedicated permission keys (M34 permission seed).
    const ACTION_PERMISSIONS: Record<string, string> = {
      add_line: 'payroll.edit',
      update_factor: 'payroll.edit',
      sign_antidup: 'payroll.sign_antidup',
      publish_award: 'payroll.award.publish',
    }
    const requiredPermission = ACTION_PERMISSIONS[body.action]
    if (!requiredPermission) return badRequest('Unknown action')
    const auth = await authorizeApi(requiredPermission)
    if (!auth.success) return auth.response

    if (body.action === 'update_factor') {
      const result = await updatePayrollFactorUseCase.execute({ id, multiplication_factor: body.multiplication_factor })
      if (result.isFailure) {
        if (String(result.error) === 'Payroll not found') return notFound('Payroll not found')
        return badRequest(String(result.error))
      }
      return ok(result.value)
    }

    if (body.action === 'add_line') {
      // Strict passthrough (M4 review fix C5): NO fabricated defaults. Previously
      // this route invented share_reg_id / owner_id / plot_no and coerced money &
      // acres with ?? fallbacks, so AddPayrollLineSchema's constraints could never
      // fire and statutory register linkage was polluted with fake values.
      // Required statutory quantities are presence-checked here with a clear
      // message; type/range validation happens in AddPayrollLineSchema inside the
      // use case (the single validation point). Zod defaults supply the rest.
      const shareRegId = body.share_reg_id
      const ownerId = body.owner_id
      const plotNo = body.plot_no ?? body.plot_reference
      const baseMarketValue = body.base_market_value ?? body.land_value
      const missing = [
        !ownerId && 'owner_id',
        !plotNo && 'plot_no',
        !baseMarketValue && 'base_market_value',
        (body.own_share_acres == null || Number(body.own_share_acres) <= 0) && 'own_share_acres (> 0)',
      ].filter(Boolean)
      if (!shareRegId || !ownerId || !plotNo || baseMarketValue == null || body.own_share_acres == null || Number(body.own_share_acres) <= 0) {
        return badRequest(
          `Missing required payee fields: ${missing.join(', ')}. Select an eligible share from the Land Share Register or provide the statutory valuation inputs.`
        )
      }

      const result = await addPayrollLineUseCase.execute({
        payroll_id: id,
        share_reg_id: shareRegId,
        claim_id: body.claim_id,
        form_i_claim_plot_id: body.form_i_claim_plot_id,
        owner_id: ownerId,
        payee_pan_hash: body.payee_pan_hash,
        payee_pan_last4: body.payee_pan_last4,
        payee_type: body.payee_type,
        monetary_in_lieu: body.monetary_in_lieu,
        plot_no: plotNo,
        khatian_no: body.khatian_no,
        mouza_lgd: body.mouza_lgd != null ? Number(body.mouza_lgd) : undefined,
        own_share_acres: Number(body.own_share_acres),
        base_market_value: Number(baseMarketValue),
        asset_value: body.asset_value != null ? Number(body.asset_value) : undefined,
        years_since_notification: body.years_since_notification != null ? Number(body.years_since_notification) : undefined,
        escalation_from: body.escalation_from,
        valuation_cert_file_ids: body.valuation_cert_file_ids,
      })
      if (result.isFailure) {
        if (String(result.error) === 'Payroll not found') return notFound('Payroll not found')
        return badRequest(String(result.error))
      }
      return ok(result.value, { status: 201 })
    }

    if (body.action === 'sign_antidup') {
      if (!body.role || !body.signature_date) {
        return badRequest('role and signature_date are required')
      }
      if (!hasRole(auth.user, body.role) && !isPrivileged(auth.user)) {
        return forbidden(`User does not possess the required statutory role: ${body.role}`)
      }
      const result = await signAntiDuplicationCertUseCase.execute({
        payroll_id: id,
        role: body.role,
        comments: body.comments,
        signature_date: body.signature_date,
        signed_by: auth.user.id.toString(),
      })
      if (result.isFailure) {
        return badRequest(String(result.error))
      }
      return ok(result.value)
    }

    if (body.action === 'publish_award') {
      // published_by is captured server-side from the authenticated principal —
      // never trusted from the request body (statutory attribution integrity).
      const result = await publishAwardUseCase.execute({
        payroll_id: id,
        published_by: auth.user.id.toString(),
        website_url: body.website_url,
        newspaper_references: body.newspaper_references ?? [],
        village_pasting_confirmed: Boolean(body.village_pasting_confirmed),
      })
      if (result.isFailure) {
        return badRequest(String(result.error))
      }
      return ok(result.value)
    }

    return badRequest('Unknown action')
  } catch (e) {
    return serverError('Failed to update payroll', e instanceof Error ? e.message : String(e))
  }
}
