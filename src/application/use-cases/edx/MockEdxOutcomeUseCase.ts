import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IEdxExchangeRepository } from '@/domain/interfaces/IEdxExchangeRepository'
import { PrismaEdxExchangeRepository } from '@/infrastructure/persistence/repositories/PrismaEdxExchangeRepository'
import { PHASE_EDX_REQUIREMENTS } from '@/core/workflow/guards/EdxOutcomeGuard'
import crypto from 'crypto'

export interface MockEdxOutcomeDTO {
  entityType: string
  entityId: string
  exchangeType?: string
  phase?: string
  outcomeCode?: string
  outcomePayload?: Record<string, any>
  status?: 'RECORDED' | 'DISPATCHED'
  recordedBy?: string
  remarks?: string
}

export interface MockEdxOutcomeResponse {
  exchangeId: string
  entityType: string
  entityId: string
  exchangeType: string
  status: string
  outcomeCode: string | null
  recordedBy: string
  recordedTs: string
  remarks: string | null
}

const DEFAULT_PAYLOADS: Record<string, Record<string, any>> = {
  MOC_GAZETTE_S4: {
    gazette_no: 'MOC/S4/DEV-2026/01',
    notification_date: new Date().toISOString().split('T')[0],
  },
  MOC_GAZETTE_S7: {
    gazette_no: 'MOC/S7/DEV-2026/01',
    notification_date: new Date().toISOString().split('T')[0],
  },
  MOC_GAZETTE_S9: {
    gazette_no: 'MOC/S9/DEV-2026/01',
    notification_date: new Date().toISOString().split('T')[0],
  },
  MOC_GAZETTE_S11: {
    gazette_no: 'MOC/S11/DEV-2026/01',
    notification_date: new Date().toISOString().split('T')[0],
  },
  DIRECTOR_CONSENT: {
    consent_note_no: 'DIR/TECH/DEV-2026/CON-01',
    consent_date: new Date().toISOString().split('T')[0],
  },
  CMD_SANCTION: {
    sanction_order_no: 'CMD/ECL/DEV-2026/SAN-01',
    sanction_date: new Date().toISOString().split('T')[0],
  },
  BOARD_DEVIATION: {
    resolution_no: 'ECL/BOARD/DEV-2026/RES-01',
    new_limits: { area: 150.0, budget: 500000000, emp_quota: 25 },
  },
  STATE_LA_APPLICATION: {
    demand_amount: 15000000,
    demand_no: 'STATE/LA/DEV-2026/DEM-01',
  },
  STATE_COST_DEPOSIT: {
    challan_no: 'TREASURY/CH/2026/9981',
    amount: 15000000,
  },
  STATE_RFCTLARR_19: {
    notification_no: 'STATE/RFCTLARR/19/2026/01',
    notification_date: new Date().toISOString().split('T')[0],
  },
}

export class MockEdxOutcomeUseCase implements IUseCase<MockEdxOutcomeDTO, MockEdxOutcomeResponse> {
  constructor(
    private readonly edxRepository: IEdxExchangeRepository = new PrismaEdxExchangeRepository()
  ) {}
  async execute(request: MockEdxOutcomeDTO): Promise<Result<MockEdxOutcomeResponse>> {
    try {
      const { entityType, entityId, phase, recordedBy = 'dev-tester', remarks = 'Dev/Test simulated EDX paper exchange' } = request
      let { exchangeType, outcomeCode, outcomePayload, status = 'RECORDED' } = request

      if (!entityType) {
        return Fail('Validation error: entityType is required')
      }
      if (!entityId) {
        return Fail('Validation error: entityId is required')
      }

      // If phase is given without explicit exchangeType, resolve from PHASE_EDX_REQUIREMENTS
      if (!exchangeType && phase) {
        const rule = PHASE_EDX_REQUIREMENTS[phase]
        if (!rule) {
          return Fail(`Unknown phase "${phase}". Please supply a valid phase or explicit exchangeType.`)
        }
        exchangeType = rule.exchangeType
        if (!outcomeCode && rule.allowedOutcomes && rule.allowedOutcomes.length > 0) {
          outcomeCode = rule.allowedOutcomes[0]
        }
      }

      if (!exchangeType) {
        return Fail('Validation error: either exchangeType or a valid phase must be specified')
      }

      // Set fallback outcome code if none provided
      if (!outcomeCode) {
        outcomeCode = 'APPROVED'
      }

      // Set fallback outcome payload if none provided
      if (!outcomePayload) {
        outcomePayload = DEFAULT_PAYLOADS[exchangeType] || {
          reference_no: `DEV/EDX/${exchangeType}/${Date.now()}`,
          verified_ts: new Date().toISOString(),
        }
      }

      const record = await this.edxRepository.upsertExchangeOutcome({
        entityType,
        entityId,
        exchangeType,
        status,
        outcomeCode,
        outcomePayload,
        recordedBy,
        remarks,
      })

      return Ok({
        exchangeId: record.exchange_id,
        entityType: record.entity_type,
        entityId: record.entity_id,
        exchangeType: record.exchange_type,
        status: record.status,
        outcomeCode: record.outcome_code,
        recordedBy: record.recorded_by || recordedBy,
        recordedTs: record.recorded_ts ? record.recorded_ts.toString() : String(Math.floor(Date.now() / 1000)),
        remarks: record.remarks,
      })
    } catch (err: any) {
      return Fail(err instanceof Error ? err.message : String(err))
    }
  }
}
