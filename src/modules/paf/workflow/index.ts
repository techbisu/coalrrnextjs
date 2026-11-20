/**
 * src/modules/paf/workflow/index.ts
 *
 * Module 7 (PAF Census) Workflow Plugin Export.
 */

import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin, WorkflowActionDTO } from '@/core/workflow/spine/types'
import {
  pafCensusFlow,
  pafFamilyFlow,
  PAF_FAMILY_FLOW_CODE,
  PAF_FAMILY_STATES,
} from '@/core/workflow/flows/paf.flow'
import { pafGuards } from './paf.guards'
import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { PAF_MILESTONES } from '@/core/config/paf.config'
import { GeneratePafCardUseCase } from '@/application/use-cases/paf/GeneratePafCardUseCase'
import { PrismaPafFamilyRepository } from '@/infrastructure/persistence/repositories/PrismaPafFamilyRepository'
import { nowEpoch } from '@/shared/utils/epoch'

export * from './paf.guards'

/**
 * Universal transition handler for per-family PAF census workflow.
 * Ensures domain table state, card generation, and M7 events stay synchronized
 * whether routed via dedicated use case or universal WorkflowSpineEngine.route().
 */
export async function handlePafFamilyTransition(
  actionDTO: WorkflowActionDTO,
  tx: unknown
): Promise<void> {
  const client = (tx as any) || db
  let pafId = String(
    actionDTO.meta?.paf_id ||
    actionDTO.meta?.entity_id ||
    ''
  )

  if (!pafId && client.process?.findUnique) {
    const proc = await client.process.findUnique({
      where: { id: actionDTO.processId },
      select: { entity_id: true },
    })
    if (proc?.entity_id) {
      pafId = proc.entity_id
    }
  }

  if (!pafId) return

  const toState = actionDTO.toState
  const actor = String(actionDTO.actorId || 'system')
  const toDomainState = toState.replace('PAF_', '')

  // 1. Sync paf_family.census_state in domain table
  try {
    await client.paf_family.update({
      where: { paf_id: pafId },
      data: {
        census_state: toDomainState,
        updt_ts: BigInt(nowEpoch()),
        updt_by: actor,
      },
    })
  } catch (err) {
    console.warn('[pafFamilyPlugin] sync census_state warning:', err)
  }

  // 2. State-specific milestone & domain reactions
  if (toState === PAF_FAMILY_STATES.FIELDSURVEY) {
    try {
      await client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: actionDTO.action.includes('RETURN')
            ? 'RETURNED_TO_SURVEY'
            : PAF_MILESTONES.SUBMITTED,
          outcome: 'ACHIEVED',
          entry_by: actor,
        },
      })
    } catch {}
  } else if (toState === PAF_FAMILY_STATES.VERIFICATION) {
    try {
      await client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.VERIFIED,
          outcome: 'ACHIEVED',
          entry_by: actor,
        },
      })
      // Stamp pan_verified if not yet stamped
      await client.paf_family.update({
        where: { paf_id: pafId },
        data: {
          pan_verified: true,
          pan_verified_by: actor,
          pan_verified_ts: BigInt(nowEpoch()),
        },
      })
    } catch {}
  } else if (toState === PAF_FAMILY_STATES.LOCKED) {
    // 3. Terminal state: Generate FULL Card & Trigger CENSUS_LOCKED event for Module 7 (R&R)
    try {
      await client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.LOCKED,
          outcome: 'ACHIEVED',
          entry_by: actor,
        },
      })

      const repo = new PrismaPafFamilyRepository(client)
      const generateCardUseCase = new GeneratePafCardUseCase(repo)
      const cardResult = await generateCardUseCase.execute(
        { paf_id: pafId, version: 'FULL', actor_user_id: actor },
        tx
      )

      const family = await client.paf_family.findUnique({
        where: { paf_id: pafId },
        select: { proposal_id: true, proj_cd: true },
      })

      const eventPayload = {
        event_name: 'CENSUS_LOCKED',
        module: 'paf',
        entity_id: pafId,
        user_id: actor,
        data: {
          paf_id: pafId,
          proposal_id: family?.proposal_id,
          proj_cd: family?.proj_cd,
          actor_user_id: actor,
          card_no: cardResult.isSuccess ? cardResult.value.card_no : undefined,
          locked_ts: Date.now(),
        },
      }

      await EventBus.publish(eventPayload, tx as any)
    } catch (lockErr) {
      console.error('[pafFamilyPlugin] Error handling PAF_LOCKED transition:', lockErr)
    }
  } else if (toState === PAF_FAMILY_STATES.INTAKE) {
    try {
      await client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: 'RETURNED_TO_INTAKE',
          outcome: 'ACHIEVED',
          entry_by: actor,
        },
      })
    } catch {}
  }
}

export const pafFamilyPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.PAF_CENSUS,
  flowCode: PAF_FAMILY_FLOW_CODE,
  flow: pafFamilyFlow,
  guards: pafGuards,
  onTransition: handlePafFamilyTransition,
}

export const pafCensusPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.PAF_CENSUS,
  flowCode: 'PAF_CENSUS',
  flow: pafCensusFlow,
  guards: pafGuards,
}

