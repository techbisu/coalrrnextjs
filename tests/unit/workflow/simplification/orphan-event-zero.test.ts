import { describe, it, expect } from 'vitest'
import { EVENT_REGISTRY, KNOWN_EVENTS } from '@/core/events/event-registry'
import { domainEventRegistry } from '@/core/jobs/handlers/processDomainEvent.job'

/**
 * CI Guard Test 9: Zero Orphan Events Invariant (DEC-10 / Phase 8)
 *
 * Invariant:
 * 1. Every event in EVENT_REGISTRY has a registered subscriber or handler in domainEventRegistry.
 * 2. Every handler in domainEventRegistry maps to a recognized KNOWN_EVENTS constant.
 * 3. Zero unhandled or dangling domain events in production.
 */
describe('CI Guard: Zero Orphan Events Invariant', () => {
  it('every event in EVENT_REGISTRY has a registered subscriber in domainEventRegistry', () => {
    const allEvents = Object.keys(EVENT_REGISTRY) as Array<keyof typeof EVENT_REGISTRY>
    expect(allEvents.length).toBeGreaterThanOrEqual(40)

    const orphanEvents: string[] = []

    for (const eventName of allEvents) {
      const handler = domainEventRegistry[eventName]
      if (!handler) {
        orphanEvents.push(eventName)
      }
    }

    expect(
      orphanEvents,
      `Orphan Event Violation! The following events in EVENT_REGISTRY have zero subscriber handlers: ${orphanEvents.join(', ')}`
    ).toEqual([])
  })

  it('every handler in domainEventRegistry maps to a recognized KNOWN_EVENTS constant', () => {
    const handlerKeys = Object.keys(domainEventRegistry)
    const knownEventValues = new Set(Object.values(KNOWN_EVENTS) as string[])

    const unknownHandlers: string[] = []
    for (const handlerName of handlerKeys) {
      if (!knownEventValues.has(handlerName)) {
        unknownHandlers.push(handlerName)
      }
    }

    expect(
      unknownHandlers,
      `Unrecognized handlers in domainEventRegistry not defined in KNOWN_EVENTS: ${unknownHandlers.join(', ')}`
    ).toEqual([])
  })
})
