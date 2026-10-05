import { NextRequest } from 'next/server'
import { z } from 'zod'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, forbidden, serverError } from '@/app/api/_lib'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { EventBus } from '@/core/notifications/EventBus'
import { db } from '@/lib/db'

/**
 * POST /api/edx/exchanges — PRODUCTION paper-exchange record path (CR3).
 *
 * This is the route the walks use for the REAL record-return legs: gazette
 * copies (S-4/7/9/11, S-19), apex sanction/consent scans (CMD_SANCTION,
 * DIRECTOR_CONSENT), board deviation resolutions. The dev mock
 * (/api/dev/edx/mock) covers simulated gazette legs ONLY — production's
 * actual mechanism is what gets tested (CR3-c).
 *
 * Authority: authorizeApi('edx.record') + DB scope check (BR-23 — no role
 * literals; the record must happen in the recorder's scope for proposal
 * entities).
 *
 * Validation (BR-22): zod-validated body, typed responses, 400/403/404 with
 * named fields. Timestamps via nowEpoch() (BR-6/DEC-7).
 */

const RecordExchangeSchema = z.object({
  entity_type: z.string().min(1),
  entity_id: z.string().min(1),
  exchange_type: z.string().min(1),
  outcome_code: z.string().min(1),
  outcome_payload: z.record(z.string(), z.unknown()).optional(),
  file_id: z.string().optional(),
  remarks: z.string().max(2000).optional(),
})

/** Phases whose statutory gate this route's records satisfy (EdxOutcomeGuard). */
const RECORDABLE_EXCHANGE_TYPES = new Set([
  'MOC_GAZETTE_S4',
  'MOC_GAZETTE_S7',
  'MOC_GAZETTE_S9',
  'MOC_GAZETTE_S11',
  'DIRECTOR_CONSENT',
  'CMD_SANCTION',
  'BOARD_DEVIATION',
  'STATE_LA_APPLICATION',
  'STATE_COST_DEPOSIT',
  'STATE_RFCTLARR_19',
])

/** Entity types the scope check understands (BR-23 DB-scope enforcement). */
const SCOPED_ENTITY_TYPES: Set<string> = new Set([CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE])

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = RecordExchangeSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Invalid exchange payload: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`
      )
    }
    const input = parsed.data

    // ── Authority (BR-23): permission first, then DB scope. ──
    const auth = await authorizeApi('edx.record')
    if (!auth.success) return auth.response

    if (!RECORDABLE_EXCHANGE_TYPES.has(input.exchange_type)) {
      return badRequest(
        `exchange_type '${input.exchange_type}' is not a recordable statutory exchange. Allowed: ${[...RECORDABLE_EXCHANGE_TYPES].sort().join(', ')}`
      )
    }

    // DB scope: the recorder must hold the proposal within their org scope.
    if (SCOPED_ENTITY_TYPES.has(input.entity_type)) {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: input.entity_id },
        select: { area_cd: true, mine_cd: true, workflow_code: true },
      })
      if (!proposal) {
        return badRequest(`entity_id '${input.entity_id}' does not exist`)
      }
      const { UserScopeService } = await import('@/core/authorization/services/UserScopeService')
      const scope = UserScopeService.buildEffectiveScope(
        await db.user_org_scope.findMany({ where: { user_id: Number(auth.user.id) } })
      )
      const inScope =
        scope.level === 'HQ' ||
        (scope.level === 'AREA' && scope.areaIds.includes(proposal.area_cd)) ||
        (scope.level === 'UNIT' && (scope.unitsByArea[proposal.area_cd] ?? []).includes(proposal.mine_cd))
      if (!inScope) {
        return forbidden(
          `Proposal ${input.entity_id} (area ${proposal.area_cd}) is outside your org scope (${scope.level}).`
        )
      }
    }

    // The exchange type must be cataloged (paper-world master data — fail loud).
    const cataloged = await db.external_exchange_type.findUnique({
      where: { exchange_type: input.exchange_type },
    })
    if (!cataloged) {
      return badRequest(`exchange_type '${input.exchange_type}' is not cataloged in master.external_exchange_type`)
    }

    // Upsert the exchange: one active exchange per (entity, type).
    const existing = await db.exchange.findFirst({
      where: {
        entity_type: input.entity_type,
        entity_id: input.entity_id,
        exchange_type: input.exchange_type,
      },
    })

    const outcomePayload: Record<string, any> = {
      ...(input.outcome_payload ?? {}),
      ...(input.file_id ? { file_id: input.file_id } : {}),
    }
    const ts = nowEpoch()

    const record = existing
      ? await db.exchange.update({
          where: { exchange_id: existing.exchange_id },
          data: {
            status: 'RECORDED',
            recorded_by: auth.user.id,
            recorded_ts: ts,
            returned_ts: ts,
            outcome_code: input.outcome_code,
            outcome_payload: outcomePayload,
            remarks: input.remarks ?? null,
          },
        })
      : await db.exchange.create({
          data: {
            exchange_id: crypto.randomUUID(),
            entity_type: input.entity_type,
            entity_id: input.entity_id,
            exchange_type: input.exchange_type,
            status: 'RECORDED',
            dispatched_by: auth.user.id,
            dispatched_ts: ts - BigInt(86400),
            due_ts: ts + BigInt(86400 * 30),
            returned_ts: ts,
            recorded_by: auth.user.id,
            recorded_ts: ts,
            outcome_code: input.outcome_code,
            outcome_payload: outcomePayload,
            remarks: input.remarks ?? null,
          },
        })

    // WORKFLOW_UPDATED keeps checklist-context sync and audit hooks alive.
    await EventBus.publish({
      event_name: 'WORKFLOW_UPDATED',
      module: MODULE_CODES.LAND_SCHEDULE,
      entity_id: input.entity_id,
      user_id: auth.user.id,
      data: {
        action: 'edx_outcome_recorded',
        exchange_type: input.exchange_type,
        outcome_code: input.outcome_code,
        comments: input.remarks,
      },
    })

    return ok({
      exchange_id: record.exchange_id,
      entity_type: record.entity_type,
      entity_id: record.entity_id,
      exchange_type: record.exchange_type,
      status: record.status,
      outcome_code: record.outcome_code,
      recorded_by: record.recorded_by,
      recorded_ts: record.recorded_ts?.toString() ?? null,
    })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[EdxExchangeRecord] error:', message)
    return serverError('An internal error occurred while recording the exchange')
  }
}
