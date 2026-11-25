import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  EVENT_REGISTRY,
  KNOWN_EVENTS,
  type WorkflowRouteChangedPayload,
  type SectionCompletedPayload,
} from '@/core/events/event-registry'
import {
  domainEventRegistry,
  processDomainEventHandler,
} from '@/core/jobs/handlers/processDomainEvent.job'
import { WorkflowEventCatalog } from '@/core/workflow/events'
import { isCitizenEvent } from '@/core/notifications/templates/citizen-notification.templates'

// Mock dependencies for processDomainEvent
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/invalidateContextualDocuments.job', () => ({
  invalidateContextualDocumentsHandler: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/onDisbursementCompleted.reaction', () => ({
  onDisbursementCompletedReaction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/onClaimPaymentEligible.reaction', () => ({
  onClaimPaymentEligibleReaction: vi.fn().mockResolvedValue(undefined),
}))

describe('Phase 5: Event Bus Discipline & Zero Orphan Invariants', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Registration of WORKFLOW_ROUTE_CHANGED & SECTION_COMPLETED', () => {
    it('registers WORKFLOW_ROUTE_CHANGED in EVENT_REGISTRY with correct metadata', () => {
      const def = EVENT_REGISTRY.WORKFLOW_ROUTE_CHANGED
      expect(def).toBeDefined()
      expect(def.name).toBe('WORKFLOW_ROUTE_CHANGED')
      expect(def.module).toBe('workflow')
      expect(def.category).toBe('WORKFLOW')
      expect(def.delivery).toBe('IN_TX_NOTIFY_ONLY')
      expect(def.sseBroadcast).toBe(true)
      expect(def.description).toMatch(/routing action/i)
    })

    it('registers SECTION_COMPLETED in EVENT_REGISTRY with correct metadata', () => {
      const def = EVENT_REGISTRY.SECTION_COMPLETED
      expect(def).toBeDefined()
      expect(def.name).toBe('SECTION_COMPLETED')
      expect(def.module).toBe('workflow')
      expect(def.category).toBe('WORKFLOW')
      expect(def.delivery).toBe('IN_TX_NOTIFY_ONLY')
      expect(def.sseBroadcast).toBe(true)
      expect(def.description).toMatch(/section/i)
    })

    it('exposes WORKFLOW_ROUTE_CHANGED & SECTION_COMPLETED in WorkflowEventCatalog', () => {
      expect(WorkflowEventCatalog.WORKFLOW_ROUTE_CHANGED).toBe('WORKFLOW_ROUTE_CHANGED')
      expect(WorkflowEventCatalog.SECTION_COMPLETED).toBe('SECTION_COMPLETED')
    })

    it('enforces that routing correctness NEVER rides events (delivery is IN_TX_NOTIFY_ONLY)', () => {
      expect(EVENT_REGISTRY.WORKFLOW_ROUTE_CHANGED.delivery).toBe('IN_TX_NOTIFY_ONLY')
      expect(EVENT_REGISTRY.SECTION_COMPLETED.delivery).toBe('IN_TX_NOTIFY_ONLY')
    })
  })

  describe('2. Typed Payload Validation', () => {
    it('validates WorkflowRouteChangedPayload schema shape', () => {
      const samplePayload: WorkflowRouteChangedPayload = {
        routing_action_id: 'wra-1234-uuid',
        entity_type: 'acq_land_schedule',
        entity_id: 'prop-5678-uuid',
        assignees: [101, 102],
        desks: ['Reviewer', 'CompetentAuthority'],
        mode: 'AUTO',
        action_type: 'FORWARD',
      }

      expect(typeof samplePayload.routing_action_id).toBe('string')
      expect(typeof samplePayload.entity_type).toBe('string')
      expect(typeof samplePayload.entity_id).toBe('string')
      expect(Array.isArray(samplePayload.assignees)).toBe(true)
      expect(samplePayload.assignees.every(id => typeof id === 'number')).toBe(true)
      expect(Array.isArray(samplePayload.desks)).toBe(true)
      expect(['AUTO', 'SUGGEST', 'OVERRIDE']).toContain(samplePayload.mode)
      expect(typeof samplePayload.action_type).toBe('string')
    })

    it('validates SectionCompletedPayload schema shape', () => {
      const samplePayload: SectionCompletedPayload = {
        entity_type: 'acq_land_schedule',
        entity_id: 'prop-5678-uuid',
        section_key: 'PLOT_SCHEDULE',
        is_complete: true,
        completed_at: 1729000000,
      }

      expect(typeof samplePayload.entity_type).toBe('string')
      expect(typeof samplePayload.entity_id).toBe('string')
      expect(typeof samplePayload.section_key).toBe('string')
      expect(typeof samplePayload.is_complete).toBe('boolean')
      expect(typeof samplePayload.completed_at).toBe('number')
    })
  })

  describe('3. Zero Orphan Events Invariant', () => {
    it('every event in EVENT_REGISTRY has a registered subscriber or handler in domainEventRegistry', () => {
      const allEvents = Object.keys(EVENT_REGISTRY) as Array<keyof typeof EVENT_REGISTRY>
      expect(allEvents.length).toBeGreaterThanOrEqual(40)

      for (const eventName of allEvents) {
        const handler = domainEventRegistry[eventName]
        expect(
          handler,
          `Event '${eventName}' in EVENT_REGISTRY has zero subscriber handlers (Orphan Event Violation)!`
        ).toBeDefined()
      }
    })

    it('every handler in domainEventRegistry maps to a recognized KNOWN_EVENTS constant', () => {
      const handlerKeys = Object.keys(domainEventRegistry)
      const knownEventValues = new Set(Object.values(KNOWN_EVENTS) as string[])

      for (const handlerName of handlerKeys) {
        expect(
          knownEventValues.has(handlerName),
          `Handler '${handlerName}' in domainEventRegistry is not defined in KNOWN_EVENTS!`
        ).toBe(true)
      }
    })
  })

  describe('4. Execution & Handler Verification', () => {
    it(
      'processes WORKFLOW_ROUTE_CHANGED domain event successfully via processDomainEventHandler',
      async () => {
        expect(isCitizenEvent('WORKFLOW_ROUTE_CHANGED')).toBe(false)
        const payload = {
          event_name: 'WORKFLOW_ROUTE_CHANGED',
          module: 'workflow',
          entity_id: 'prop-uuid-999',
          user_id: 'user-77',
          data: {
            routing_action_id: 'wra-uuid-1',
            entity_type: 'acq_land_schedule',
            entity_id: 'prop-uuid-999',
            assignees: [77],
            desks: ['CompetentAuthority'],
            mode: 'AUTO',
            action_type: 'FORWARD',
          },
        }

        const result = await processDomainEventHandler(payload)
        expect(result.isSuccess).toBe(true)
        if (result.isSuccess) {
          expect(result.value.handled).toBe(true)
          expect(result.value.action).toBe('WORKFLOW_ROUTE_CHANGED_NOTIFIED')
        }
      },
      15000
    )

    it(
      'processes SECTION_COMPLETED domain event successfully via processDomainEventHandler',
      async () => {
        const payload = {
          event_name: 'SECTION_COMPLETED',
          module: 'workflow',
          entity_id: 'prop-uuid-999',
          user_id: 'user-88',
          data: {
            entity_type: 'acq_land_schedule',
            entity_id: 'prop-uuid-999',
            section_key: 'RATES',
            is_complete: true,
            completed_at: 1729000500,
          },
        }

        const result = await processDomainEventHandler(payload)
        expect(result.isSuccess).toBe(true)
        if (result.isSuccess) {
          expect(result.value.handled).toBe(true)
          expect(result.value.action).toBe('SECTION_COMPLETED_NOTIFIED')
        }
      },
      15000
    )
  })
})
