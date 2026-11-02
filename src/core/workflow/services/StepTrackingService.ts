/**
 * StepTrackingService — manages micro-step completion & sub-task tracking.
 * Decommissioned: process_step_tracking table dropped in M81.
 */
import 'server-only'
import { Result, Ok } from '@/core'

export interface StepTrackingRecord {
  id: string
  instance_id: string
  entity_type: string
  entity_id: string
  step_group: string
  step_key: string
  status: 'PENDING' | 'COMPLETED' | 'SKIPPED'
  remarks: string | null
  completed_by: number | null
  completed_at: Date | null
  entry_ts: Date
  updt_ts: Date
}

export interface CompleteStepDTO {
  entityType: string
  entityId: string
  stepGroup: string
  stepKey: string
  userId: number
  remarks?: string
}

export interface StepGroupStatusResult {
  stepGroup: string
  isComplete: boolean
  totalSteps: number
  completedSteps: number
  pendingSteps: number
  steps: StepTrackingRecord[]
}

export class StepTrackingService {
  async initializeSteps(_entityType: string, _entityId: string, _stepGroup: string, _instanceId?: string): Promise<Result<StepTrackingRecord[]>> {
    return Ok([])
  }

  async completeStep(dto: CompleteStepDTO): Promise<Result<StepTrackingRecord>> {
    const record: StepTrackingRecord = {
      id: 'step-ack',
      instance_id: 'default',
      entity_type: dto.entityType,
      entity_id: dto.entityId,
      step_group: dto.stepGroup,
      step_key: dto.stepKey,
      status: 'COMPLETED',
      remarks: dto.remarks || null,
      completed_by: dto.userId,
      completed_at: new Date(),
      entry_ts: new Date(),
      updt_ts: new Date(),
    }
    return Ok(record)
  }

  async getStepStatus(
    _entityType: string,
    _entityId: string,
    stepGroup: string
  ): Promise<Result<StepGroupStatusResult>> {
    return Ok({
      stepGroup,
      isComplete: true,
      totalSteps: 0,
      completedSteps: 0,
      pendingSteps: 0,
      steps: [],
    })
  }

  async isGroupComplete(
    _entityType: string,
    _entityId: string,
    _stepGroup: string
  ): Promise<Result<boolean>> {
    return Ok(true)
  }

  async isStepGroupComplete(
    entityType: string,
    entityId: string,
    stepGroup: string
  ): Promise<Result<boolean>> {
    return this.isGroupComplete(entityType, entityId, stepGroup)
  }

  async resetSteps(
    _entityType: string,
    _entityId: string,
    _stepGroup: string
  ): Promise<Result<void>> {
    return Ok(undefined)
  }
}

export const stepTrackingService = new StepTrackingService()
