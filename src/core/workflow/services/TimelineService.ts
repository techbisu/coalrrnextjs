import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'

export interface RecordTimelineEventDTO {
  processInstanceId: string
  eventType: string
  eventCategory: 'WORKFLOW' | 'TASK' | 'CHECKLIST' | 'MILESTONE' | 'DOCUMENT' | 'SIGNATURE' | string
  actorUserId?: number
  actorRole?: string
  /** Phase the proposal moved FROM (replaces old from_state) */
  fromPhase?: string
  /** Phase the proposal moved TO (replaces old to_state) */
  toPhase?: string
  taskId?: string
  documentId?: string
  milestoneId?: string
  targetUserId?: number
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
      const event = await db.timeline_event.create({
        data: {
          process_instance_id: dto.processInstanceId,
          event_type: dto.eventType,
          event_category: dto.eventCategory,
          actor_user_id: dto.actorUserId ?? null,
          actor_role: dto.actorRole ?? null,
          from_phase: dto.fromPhase ?? null,
          to_phase: dto.toPhase ?? null,
          task_id: dto.taskId ?? null,
          document_id: dto.documentId ?? null,
          milestone_id: dto.milestoneId ?? null,
          target_user_id: dto.targetUserId ?? null,
          target_scope: dto.targetScope ?? {},
          message: dto.message ?? null,
          metadata_json: dto.metadataJson ?? {},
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
