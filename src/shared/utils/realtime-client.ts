/**
 * Realtime Connection Pool (EventSource Multiplexer)
 *
 * Problem:
 * In HTTP/1.1 (Next.js development mode on localhost), browsers enforce a hard limit
 * of 6 concurrent TCP connections per origin. When multiple UI components (e.g.
 * ProposalHeaderSection, SectionStatusCards, useWorkflowSnapshot, GenericChecklistWorkspace)
 * each open independent EventSource streams to `/api/workflow/realtime/stream`, they
 * consume 4–5 connections. Combined with preview iframes, the connection pool becomes
 * 100% saturated. Any subsequent fetch() calls (form saves, signing, queries) are queued
 * in a Stalled state until an SSE stream or iframe unmounts.
 *
 * Solution:
 * This singleton connection pool multiplexes all event listeners onto a SINGLE EventSource
 * connection per normalized stream URL. Components subscribe to events and unsubscribe on
 * unmount without spawning duplicate HTTP connections.
 */

export type EventHandler = (event: MessageEvent) => void;

export interface ConnectionEntry {
  source: EventSource;
  listeners: Map<string, Set<EventHandler>>;
  refCount: number;
  closeTimeout?: NodeJS.Timeout;
}

export class RealtimeConnectionPool {
  private connections = new Map<string, ConnectionEntry>();

  subscribe(url: string, eventName: string, handler: EventHandler): () => void {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return () => {};

    let entry = this.connections.get(url);
    if (!entry) {
      const source = new EventSource(url);
      const listeners = new Map<string, Set<EventHandler>>();

      source.onerror = (e) => {
        const errorListeners = listeners.get('error');
        if (errorListeners) {
          errorListeners.forEach((fn) => {
            try {
              fn(e as any);
            } catch (err) {
              console.warn('[RealtimePool] Error in error listener:', err);
            }
          });
        }
      };

      entry = { source, listeners, refCount: 0 };
      this.connections.set(url, entry);
    }

    if (entry.closeTimeout) {
      clearTimeout(entry.closeTimeout);
      entry.closeTimeout = undefined;
    }

    entry.refCount++;

    let eventSet = entry.listeners.get(eventName);
    if (!eventSet) {
      eventSet = new Set();
      entry.listeners.set(eventName, eventSet);

      entry.source.addEventListener(eventName, (e: MessageEvent) => {
        const currentSet = entry?.listeners.get(eventName);
        if (currentSet) {
          currentSet.forEach((cb) => {
            try {
              cb(e);
            } catch (err) {
              console.error(`[RealtimePool] Error in event listener for ${eventName}:`, err);
            }
          });
        }
      });
    }

    eventSet.add(handler);

    return () => {
      this.unsubscribe(url, eventName, handler);
    };
  }

  unsubscribe(url: string, eventName: string, handler: EventHandler): void {
    const entry = this.connections.get(url);
    if (!entry) return;

    const eventSet = entry.listeners.get(eventName);
    if (eventSet) {
      eventSet.delete(handler);
    }

    entry.refCount--;
    if (entry.refCount <= 0) {
      // Delay closing slightly (2000ms) to prevent thrashing during fast remounts / React StrictMode
      entry.closeTimeout = setTimeout(() => {
        try {
          entry.source.close();
        } catch {}
        this.connections.delete(url);
      }, 2000);
    }
  }

  /** For unit testing: close all active connections immediately */
  reset(): void {
    for (const [, entry] of this.connections) {
      try {
        if (entry.closeTimeout) clearTimeout(entry.closeTimeout);
        entry.source.close();
      } catch {}
    }
    this.connections.clear();
  }

  /** For unit testing / diagnostics */
  getActiveConnectionCount(): number {
    return this.connections.size;
  }
}

export const realtimePool = new RealtimeConnectionPool();
