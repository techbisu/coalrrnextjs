/**
 * src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts
 *
 * Clean Architecture Use Case: Advance Disbursement Workflow Lifecycle (DEC-40).
 * Connects Module 8 (DISBURSEMENT) to WorkflowSpineEngine.
 * Enforces 4-way statutory convergence join (DEC-33/DEC-37), Form-D append-only ledger
 * with SHA-256 idempotency (DEC-34), and BR-2 XOR burn (AREA_EXHAUSTED_MONETARY).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { DISBURSEMENT_STATES } from '@/core/workflow/flows/disbursement.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import {
  ConvergenceGate,
  ConvergenceError,
} from '@/modules/disbursement/services/ConvergenceGate'
import type {
  ConvergenceCandidateInput,
  ConvergenceDiagnosis,
} from '@/modules/disbursement/interfaces/IConvergenceService'
import {
  FormDLedgerService,
  FormDTransactionPayload,
  FormDTransactionResult,
} from '@/modules/disbursement/services/FormDLedgerService'
import {
  BankBatchFileGenerator,
  BankBatchLineItem,
  BankBatchFileOutput,
} from '@/modules/disbursement/services/BankBatchFileGenerator'
import type { IDisbursementRepository } from '@/modules/disbursement/interfaces/IDisbursementRepository'

export interface AdvanceDisbursementRequest {
  batchId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    candidate?: ConvergenceCandidateInput
    candidates?: ConvergenceCandidateInput[]
    lines?: Array<{
      line_id: string
      claim_id?: string | null
      amount: number | string
      ifsc: string
      beneficiary_name?: string
      account_number?: string
      monetary_in_lieu?: boolean
      share_reg_id?: string
      proposal_id?: string
      plot_id?: string | null
      [key: string]: any
    }>
    [key: string]: any
  }
  processId?: string
}

export interface AdvanceDisbursementResponse {
  action: WorkflowActionDTO
  convergenceDiagnosis?: ConvergenceDiagnosis
  batchFile?: BankBatchFileOutput
  transactions?: FormDTransactionResult[]
  burnedShares?: string[]
}

export class AdvanceDisbursementUseCase
  implements IUseCase<AdvanceDisbursementRequest, AdvanceDisbursementResponse>
{
  private engine: WorkflowSpineEngine
  private formDLedgerService: FormDLedgerService
  private disbursementRepo?: IDisbursementRepository

  constructor(options?: {
    engine?: WorkflowSpineEngine
    formDLedgerService?: FormDLedgerService
    disbursementRepo?: IDisbursementRepository
    prisma?: any
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
    this.formDLedgerService =
      options?.formDLedgerService ?? new FormDLedgerService(options?.disbursementRepo)
    this.disbursementRepo = options?.disbursementRepo
  }

  async execute(
    request: AdvanceDisbursementRequest
  ): Promise<Result<AdvanceDisbursementResponse>> {
    try {
      const { batchId, action, toState, user, justification, recommendation, meta } =
        request

      // Enforce valid numeric actor ID
      if (!user || user.id === null || isNaN(Number(user.id))) {
        return Fail('ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance disbursement')
      }

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      let convergenceDiagnosis: ConvergenceDiagnosis | undefined
      let batchFile: BankBatchFileOutput | undefined
      let transactions: FormDTransactionResult[] | undefined
      const burnedShares: string[] = []

      // 2. Gate PillarsConverged: 4-Way Statutory Convergence Join (DEC-33 / DEC-37)
      if (toState === DISBURSEMENT_STATES.PILLARS_CONVERGED) {
        const candidate = meta?.candidate
        if (candidate) {
          convergenceDiagnosis = ConvergenceGate.evaluate(candidate)
          if (!convergenceDiagnosis.is_converged) {
            return Fail(
              `CONVERGENCE_GATE_FAILED: Line failed 4-way statutory convergence gate. Missing pillars: ${convergenceDiagnosis.missing_pillars.join(', ')}`
            )
          }
        } else if (meta?.candidates && Array.isArray(meta.candidates)) {
          for (const cand of meta.candidates) {
            const diag = ConvergenceGate.evaluate(cand)
            if (!diag.is_converged) {
              return Fail(
                `CONVERGENCE_GATE_FAILED: Line failed 4-way statutory convergence gate. Missing pillars: ${diag.missing_pillars.join(', ')}`
              )
            }
          }
        }
      }

      // 3. Gate Released: Bank Batch CSV compilation, Form-D append-only ledger, and BR-2 XOR burn
      if (toState === DISBURSEMENT_STATES.RELEASED) {
        const lines = meta?.lines ?? []
        if (lines.length > 0) {
          // A. Compile bank batch file
          const batchItems: BankBatchLineItem[] = lines.map((l, idx) => ({
            line_seq: idx + 1,
            beneficiary_name: l.beneficiary_name ?? 'Beneficiary',
            account_number: l.account_number ?? '0000000000',
            ifsc_code: l.ifsc,
            amount: l.amount,
            transaction_reference: `TXN-${batchId}-${l.line_id}`,
            narration: `CMP/AWD/${batchId}`,
          }))

          batchFile = BankBatchFileGenerator.generateBatchFile(batchId, batchId, batchItems)

          // B. Append to Form-D Permanent Ledger with SHA-256 Idempotency Key (DEC-34)
          transactions = []
          for (const line of lines) {
            const txResult = await this.formDLedgerService.recordTransaction(
              {
                batch_id: batchId,
                line_id: line.line_id,
                payroll_line_id: line.payroll_line_id,
                claim_id: line.claim_id ?? null,
                amount: line.amount,
                ifsc: line.ifsc,
                beneficiary_name: line.beneficiary_name,
                proposal_id: line.proposal_id,
                plot_id: line.plot_id,
                entry_by: String(user.id ?? 'system'),
                state: 'RELEASED',
              },
              String(user.id ?? 'system')
            )
            transactions.push(txResult)

            // C. Execute BR-2 XOR burn (AREA_EXHAUSTED_MONETARY) when monetary compensation elected
            if (line.monetary_in_lieu === true && line.share_reg_id) {
              burnedShares.push(line.share_reg_id)

              // Persist AREA_EXHAUSTED_MONETARY ledger entry (irreversibly extinguishes employment nomination rights)
              try {
                let projCd: string | null = null
                if (line.proposal_id) {
                  const proposal = await db.acq_proposal.findUnique({
                    where: { proposal_id: line.proposal_id },
                    select: { proj_cd: true },
                  })
                  projCd = proposal?.proj_cd ?? null
                }
                if (projCd) {
                  await db.entitlement_ledger.create({
                    data: {
                      entry_id: randomUUID(),
                      proj_cd: projCd,
                      delta_type: 'AREA_EXHAUSTED_MONETARY',
                      share_reg_id: line.share_reg_id,
                      payroll_line_id: line.payroll_line_id ?? null,
                      reason: 'Cash-in-lieu of employment elected (BR-02 XOR burn)',
                      entry_by: String(user.id ?? 'system'),
                    },
                  })
                }
              } catch (ledgerErr) {
                // Ledger write failure should not block disbursement; log and continue
                console.error(
                  `[AdvanceDisbursementUseCase] Failed to write AREA_EXHAUSTED_MONETARY ledger for share ${line.share_reg_id}:`,
                  ledgerErr
                )
              }
            }
          }
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      let currentProc: any = null
      if (processId) {
        const procResult = await this.engine.getProcess(processId)
        if (procResult.isSuccess) {
          currentProc = procResult.value
        }
      } else {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.DISBURSEMENT,
          batchId,
          'DISBURSEMENT'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
          currentProc = procResult.value
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.DISBURSEMENT,
            entityId: batchId,
            flowCode: 'DISBURSEMENT',
            initialState: DISBURSEMENT_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
          currentProc = createResult.value
        }
      }

      // If process is already in target state (e.g. idempotent retry of RELEASE_FUNDS),
      // return existing result without re-routing.
      if (currentProc && currentProc.state === toState) {
        return Ok({
          action: {
            id: `idempotent-${processId}`,
            processId,
            action,
            fromState: toState,
            toState,
            actorId: Number(user.id ?? 1),
            justification: trimmedJustification,
            recommendation: recommendation ?? null,
            inReplyTo: null,
            meta: {
              ...meta,
              batch_hash: batchFile?.batch_hash,
              total_amount: batchFile?.total_amount,
              line_count: batchFile?.line_count,
              burnedShares,
            },
            createdAt: new Date(),
          },
          convergenceDiagnosis,
          batchFile,
          transactions,
          burnedShares,
        })
      }

      // 5. Execute transition route via single-writer spine
      const actorId =
        user.id !== null && user.id !== undefined ? Number(user.id) : 1

      const enrichedMeta = {
        ...meta,
        batch_hash: batchFile?.batch_hash,
        total_amount: batchFile?.total_amount,
        line_count: batchFile?.line_count,
        burnedShares,
      }

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta: enrichedMeta,
      })

      if (routeResult.isFailure) {
        return Fail(routeResult.error)
      }

      return Ok({
        action: routeResult.value,
        convergenceDiagnosis,
        batchFile,
        transactions,
        burnedShares,
      })
    } catch (err: any) {
      return Fail(`ADVANCE_DISBURSEMENT_FAILED: ${err.message}`)
    }
  }
}
