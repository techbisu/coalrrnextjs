import type { PrismaClient } from '@/lib/generated/prisma/client'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export async function seedWorkflowActionHistory(db: PrismaClient) {
  console.log('🌱 Seeding workflow_action_history...')

  const proposal = await db.acq_proposal.findFirst()
  if (!proposal) return

  const existing = await (db as any).workflow_action_history.findFirst({
    where: { entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, entity_id: proposal.proposal_id }
  })

  if (!existing) {
    await (db as any).workflow_action_history.create({
      data: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposal.proposal_id,
        workflow_code: 'LAND_SCHEDULE',
        action: 'submit_to_unit',
        from_state: 'DRAFTING',
        to_state: 'UNIT_SUBMITTED',
        comments: 'Initial survey plot schedule attached and submitted for verification.',
        entry_by: proposal.entry_by || 'system',
        updt_by: proposal.entry_by || 'system'
      }
    })
  }
}
