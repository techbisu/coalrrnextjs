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

  const { searchParams } = new URL(req.url);
  const entityType = searchParams.get('entityType');
  const entityId = searchParams.get('entityId');

  const encoder = new TextEncoder();
  let lastCheckedTime = new Date();
  let processedIdsAtLastTime = new Set<string>();
  let closed = false;

  const customStream = new ReadableStream({
    async start(controller) {
      const safeEnqueue = (data: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(data);
        } catch {
          closed = true;
          clearInterval(interval);
        }
      };

      // Send initial heartbeat
      safeEnqueue(encoder.encode(`event: connected\ndata: {"time":"${new Date().toISOString()}"}\n\n`));

      const interval = setInterval(async () => {
        if (closed) {
          clearInterval(interval);
          return;
        }
        try {
          // Check for recent events in outbox_events table, draining all events in batches of 50
          let hasMore = true;
          let burstLimit = 10; // Up to 500 events drained per 2-second tick in high-burst scenarios
          let totalBatchesFound = 0;

          while (hasMore && !closed && burstLimit > 0) {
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
        } catch (error) {
          if (!closed) {
            console.error('[WorkflowRealtimeSSE] Polling error:', error);
          }
        }
      }, 2000);

      req.signal.addEventListener('abort', () => {
        closed = true;
        clearInterval(interval);
        try { controller.close(); } catch { /* already closed */ }
      });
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
