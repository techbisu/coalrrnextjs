import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authUser = await getCurrentUser();
  if (!authUser) {
    return new Response('Unauthorized', { status: 401 });
  }

  if (req.signal.aborted) {
    return new Response(null, { status: 204 });
  }

  const { searchParams } = new URL(req.url);
  const entityType = searchParams.get('entityType');
  const entityId = searchParams.get('entityId');

  const encoder = new TextEncoder();
  let lastCheckedTime = new Date();
  let processedIdsAtLastTime = new Set<string>();
  let closed = false;
  let timerId: NodeJS.Timeout | null = null;
  let consecutiveErrors = 0;

  const BASE_POLL_INTERVAL_MS = 3000;
  const MAX_BACKOFF_MS = 15000;

  const customStream = new ReadableStream({
    async start(controller) {
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const safeEnqueue = (data: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(data);
        } catch {
          cleanup();
        }
      };

      // Send initial heartbeat
      safeEnqueue(encoder.encode(`event: connected\ndata: {"time":"${new Date().toISOString()}"}\n\n`));

      const scheduleNext = (delayMs: number) => {
        if (closed || req.signal.aborted) return;
        timerId = setTimeout(poll, delayMs);
      };

      const poll = async () => {
        if (closed || req.signal.aborted) {
          cleanup();
          return;
        }

        try {
          // Check for recent events in outbox_events table, draining all events in batches of 50
          let hasMore = true;
          let burstLimit = 10; // Up to 500 events drained per tick in high-burst scenarios
          let totalBatchesFound = 0;

          while (hasMore && !closed && !req.signal.aborted && burstLimit > 0) {
            burstLimit--;
            const timeCondition = {
              OR: [
                { created_at: { gt: lastCheckedTime } },
                {
                  created_at: lastCheckedTime,
                  id: { notIn: Array.from(processedIdsAtLastTime) },
                },
              ],
            };

            const entityCondition = entityId
              ? {
                  OR: [
                    { payload: { path: ['entity_id'], equals: entityId } },
                    { payload: { path: ['data', 'checkable_id'], equals: entityId } },
                    { payload: { path: ['data', 'entity_id'], equals: entityId } },
                  ],
                }
              : null;

            const recentEvents = await db.outbox_events.findMany({
              where: {
                AND: entityCondition ? [timeCondition, entityCondition] : [timeCondition],
              },
              take: 50,
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
            });

            if (recentEvents.length > 0) {
              totalBatchesFound++;
              const newestTime = recentEvents[recentEvents.length - 1].created_at;
              if (newestTime.getTime() > lastCheckedTime.getTime()) {
                lastCheckedTime = newestTime;
                processedIdsAtLastTime = new Set(
                  recentEvents
                    .filter((e) => e.created_at.getTime() === newestTime.getTime())
                    .map((e) => e.id)
                );
              } else {
                for (const e of recentEvents) {
                  processedIdsAtLastTime.add(e.id);
                }
              }

              const eventData = JSON.stringify({
                events: recentEvents.map((e) => ({
                  id: e.id,
                  eventName: e.event_name,
                  module: e.module,
                  payload: e.payload,
                })),
                timestamp: new Date().toISOString(),
              });

              safeEnqueue(encoder.encode(`event: WORKFLOW_UPDATED\ndata: ${eventData}\n\n`));

              // Broadcast individual named events (WORKFLOW_ROUTE_CHANGED, SECTION_COMPLETED, etc.)
              for (const e of recentEvents) {
                const singlePayload = (e.payload as any)?.data || e.payload;
                const singleData = JSON.stringify({
                  id: e.id,
                  eventName: e.event_name,
                  module: e.module,
                  payload: singlePayload,
                  timestamp: new Date().toISOString(),
                });
                safeEnqueue(encoder.encode(`event: ${e.event_name}\ndata: ${singleData}\n\n`));
              }

              if (recentEvents.length < 50) {
                hasMore = false;
              }
            } else {
              hasMore = false;
            }
          }

          if (totalBatchesFound === 0) {
            // Keepalive ping
            safeEnqueue(encoder.encode(`: ping\n\n`));
          }

          consecutiveErrors = 0;
          scheduleNext(BASE_POLL_INTERVAL_MS);
        } catch (error: any) {
          if (closed || req.signal.aborted) {
            cleanup();
            return;
          }

          consecutiveErrors++;
          const errMessage = String(error?.message || error);
          const isPoolTimeout =
            errMessage.includes('timeout exceeded when trying to connect') ||
            error?.code === 'P2024' ||
            errMessage.includes('Connection pool timeout');

          const backoffDelay = Math.min(
            BASE_POLL_INTERVAL_MS * Math.pow(1.5, consecutiveErrors),
            MAX_BACKOFF_MS
          );

          if (isPoolTimeout) {
            console.warn(
              `[WorkflowRealtimeSSE] Connection pool busy (${entityId || 'global'}). Backing off for ${Math.round(backoffDelay)}ms (attempt ${consecutiveErrors})`
            );
          } else {
            console.error('[WorkflowRealtimeSSE] Polling error:', errMessage);
          }

          scheduleNext(backoffDelay);
        }
      };

      req.signal.addEventListener('abort', cleanup, { once: true });

      // Start the recursive polling loop
      scheduleNext(BASE_POLL_INTERVAL_MS);
    },
    cancel() {
      if (!closed) {
        closed = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
      }
    },
  });

  return new Response(customStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
