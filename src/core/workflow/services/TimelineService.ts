import { db } from '@/lib/db'
import type { Prisma } from '@/lib/generated/prisma/client'
import { Result, Ok, Fail } from '@/core'

export interface RecordTimelineEventDTO {
  processInstanceId: string
  eventType: string
  eventCategory: 'WORKFLOW' | 'TASK' | 'CHECKLIST' | 'MILESTONE' | 'DOCUMENT' | 'SIGNATURE' | string
  actorUserId?: number | string
  actorRole?: string
  /** Phase the proposal moved FROM (replaces old from_state) */
  fromPhase?: string
  /** Phase the proposal moved TO (replaces old to_state) */
  toPhase?: string
  taskId?: string
  documentId?: string
  milestoneId?: string
  targetUserId?: number | string
  targetScope?: Record<string, unknown>
  message?: string
  metadataJson?: Record<string, unknown>
}

export class TimelineService {
  /**
   * Records a unified timeline event into the process stream.
   */
  async recordEvent(dto: RecordTimelineEventDTO): Promise<Result<any>> {
    try {
      const actorUserIdNum = typeof dto.actorUserId === 'number'
        ? (isNaN(dto.actorUserId) ? null : dto.actorUserId)
        : (dto.actorUserId && !isNaN(Number(dto.actorUserId)) ? Number(dto.actorUserId) : null)

      const targetUserIdNum = typeof dto.targetUserId === 'number'
        ? (isNaN(dto.targetUserId) ? null : dto.targetUserId)
        : (dto.targetUserId && !isNaN(Number(dto.targetUserId)) ? Number(dto.targetUserId) : null)

      const entryBy = typeof dto.actorUserId === 'string' && dto.actorUserId ? dto.actorUserId : 'system'

      const event = await db.timeline_event.create({
        data: {
          process_instance_id: dto.processInstanceId,
          event_type: dto.eventType,
          event_category: dto.eventCategory,
          actor_user_id: actorUserIdNum,
          actor_role: dto.actorRole ?? null,
          from_phase: dto.fromPhase ?? null,
          to_phase: dto.toPhase ?? null,
          task_id: dto.taskId ?? null,
          document_id: dto.documentId ?? null,
          milestone_id: dto.milestoneId ?? null,
          target_user_id: targetUserIdNum,
          target_scope: (dto.targetScope ?? {}) as Prisma.InputJsonValue,
          message: dto.message ?? null,
          metadata_json: (dto.metadataJson ?? {}) as Prisma.InputJsonValue,
          entry_by: entryBy,
        },
      })
      return Ok(event)
    } catch (e: any) {
      console.error('[TimelineService] recordEvent error:', e)
      return Fail(e.message ?? 'Failed to record timeline event')
    }
  }

  /**
   * Reads unified timeline events for a process instance — newest first.
   * Includes actor and target user info for rendering user-to-user cards.
   */
  async getTimelineForProcess(processInstanceId: string): Promise<Result<any[]>> {
    try {
      const events = await db.timeline_event.findMany({
        where: { process_instance_id: processInstanceId },
        orderBy: { created_at: 'desc' },
      })
      return Ok(events)
    } catch (e: any) {
      console.error('[TimelineService] getTimelineForProcess error:', e)
      return Fail(e.message ?? 'Failed to query timeline events')
    }
  }
}

export const timelineService = new TimelineService()
