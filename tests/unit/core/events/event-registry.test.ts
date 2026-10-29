import { describe, it, expect } from 'vitest'
import {
  EVENT_REGISTRY,
  KNOWN_EVENTS,
  type ChecklistItemSubmittedPayload,
  type ChecklistStageSatisfiedPayload,
  type ChecklistUpdatedPayload,
} from '@/core/events/event-registry'

describe('Checklist Domain Events in event-registry', () => {
  it('defines CHECKLIST_ITEM_SUBMITTED, CHECKLIST_STAGE_SATISFIED, and CHECKLIST_UPDATED in KNOWN_EVENTS', () => {
    expect(KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED).toBe('CHECKLIST_ITEM_SUBMITTED')
    expect(KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED).toBe('CHECKLIST_STAGE_SATISFIED')
    expect(KNOWN_EVENTS.CHECKLIST_UPDATED).toBe('CHECKLIST_UPDATED')
  })

  it('registers CHECKLIST_ITEM_SUBMITTED with expected metadata', () => {
    const def = EVENT_REGISTRY.CHECKLIST_ITEM_SUBMITTED
    expect(def).toBeDefined()
    expect(def.name).toBe('CHECKLIST_ITEM_SUBMITTED')
    expect(def.module).toBe('checklist')
    expect(def.category).toBe('DOMAIN')
    expect(def.delivery).toBe('REACTION_SUBSCRIBED')
    expect(def.sseBroadcast).toBe(true)
  })

  it('registers CHECKLIST_STAGE_SATISFIED with expected metadata', () => {
    const def = EVENT_REGISTRY.CHECKLIST_STAGE_SATISFIED
    expect(def).toBeDefined()
    expect(def.name).toBe('CHECKLIST_STAGE_SATISFIED')
    expect(def.module).toBe('checklist')
    expect(def.category).toBe('WORKFLOW')
    expect(def.delivery).toBe('REACTION_SUBSCRIBED')
    expect(def.sseBroadcast).toBe(true)
  })

  it('registers CHECKLIST_UPDATED with expected metadata', () => {
    const def = EVENT_REGISTRY.CHECKLIST_UPDATED
    expect(def).toBeDefined()
    expect(def.name).toBe('CHECKLIST_UPDATED')
    expect(def.module).toBe('checklist')
    expect(def.category).toBe('DOMAIN')
    expect(def.delivery).toBe('IN_TX_NOTIFY_ONLY')
    expect(def.sseBroadcast).toBe(true)
  })

  it('verifies typed payload structures', () => {
    const itemPayload: ChecklistItemSubmittedPayload = {
      chk_id: 'chk-1',
      checkable_type: 'acq_land_schedule',
      checkable_id: 'sched-1',
      status: 'SUBMITTED',
      document_id: 'doc-1',
      user_id: 'user-1',
      module_code: 'LAND_SCHEDULE',
    }
    expect(itemPayload.chk_id).toBe('chk-1')

    const stagePayload: ChecklistStageSatisfiedPayload = {
      stage_code: 'STAGE_1',
      checkable_type: 'acq_land_schedule',
      checkable_id: 'sched-1',
      user_id: 'user-1',
      module_code: 'LAND_SCHEDULE',
    }
    expect(stagePayload.stage_code).toBe('STAGE_1')

    const updatedPayload: ChecklistUpdatedPayload = {
      checkable_type: 'acq_land_schedule',
      checkable_id: 'sched-1',
      module_code: 'LAND_SCHEDULE',
      timestamp: Date.now(),
    }
    expect(updatedPayload.checkable_id).toBe('sched-1')
  })
})

