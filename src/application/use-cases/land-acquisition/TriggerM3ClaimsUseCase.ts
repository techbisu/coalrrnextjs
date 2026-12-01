import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager, TenantTransactionContext } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { db } from '@/lib/db'
import crypto from 'crypto'

export interface TriggerM3ClaimsDTO {
  proposal_id: string
  actor?: string
  declaration_certified?: boolean
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
  userId?: string
  // NEW: Official notification fields from milestone
  notificationRefNo?: string      // Gazette/Deed ref no from newspaper
  notificationDate?: string       // Publication date
  notificationDocumentId?: string // Gazette/Deed PDF file ID
  notificationAuthority?: string  // Issuing authority
}

export interface TriggerM3ClaimsResult {
  proposal_id: string
  total_plots: number
  eligible_plots_count: number
  dropped_plots_count: number
  annexure_b_plots_count: number
  satellite_freeze_captured: boolean
  publication_created: boolean
  status: 'PUBLISHED'
}

export interface TriggerM3ClaimsPreview {
  proposal_id: string
  proposal_no: string
  proposal_title: string
  mode_id: number
  overall_status: string
  required_state: string
  statutory_vested: boolean
  total_plots: number
  eligible_plots_count: number
  dropped_plots_count: number
  annexure_b_plots_count: number
  zero_area_plots_count: number
  eligible_area_acres: number
}

export class TriggerM3ClaimsUseCase
  implements IUseCase<TriggerM3ClaimsDTO, TriggerM3ClaimsResult>
{
  private readonly transactionManager: ITransactionManager
  private readonly dbClient: any

  constructor(options?: {
    transactionManager?: ITransactionManager
    dbClient?: any
  }) {
    this.transactionManager = options?.transactionManager ?? new PrismaTransactionManager()
    this.dbClient = options?.dbClient ?? db
  }

  /**
   * Evaluates statutory milestone requirement per acquisition mode.
   */
  private getStatutoryMilestoneRules(modeId: number): {
    requiredState: string
    validStates: readonly string[]
    notificationType: string
    freezeTriggerEvent: string
  } {
    if (modeId === ACQ_MODE_ID.CBA) {
      return {
        requiredState: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        validStates: [
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
        ],
        notificationType: 'SECTION_9',
        freezeTriggerEvent: 'S9_NOTIFIED',
      }
    }

    if (modeId === ACQ_MODE_ID.RFCTLARR) {
      return {
        requiredState: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
        validStates: [
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
        ],
        notificationType: 'SECTION_19',
        freezeTriggerEvent: 'S19_NOTIFIED',
      }
    }

    // Direct Purchase (Mode 6) and other consensual / deed-based modes
    return {
      requiredState: WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
      validStates: [
        WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
        WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
      ],
      notificationType: 'DEED_EXECUTION',
      freezeTriggerEvent: 'DEED_EXECUTED',
    }
  }

  /**
   * Read-only preview of proposal eligibility and Contract C3 / BR-9 plot metrics.
   */
  async getEligibilityPreview(proposalId: string): Promise<Result<TriggerM3ClaimsPreview>> {
    try {
      if (!proposalId) {
        return Fail('PROPOSAL_ID_REQUIRED: proposal_id is required')
      }

      const proposal = await this.dbClient.acq_proposal.findUnique({
        where: { proposal_id: proposalId },
        select: {
          proposal_id: true,
          proj_cd: true,
          proposal_no: true,
          purpose_justification: true,
          acq_mode_id: true,
          overall_status: true,
        },
      })

      if (!proposal) {
        return Fail(`PROPOSAL_NOT_FOUND: Land acquisition proposal "${proposalId}" not found`)
      }

      const modeId = Number(proposal.acq_mode_id)
      const { requiredState, validStates } = this.getStatutoryMilestoneRules(modeId)
      const currentStatus = proposal.overall_status || ''
      const statutoryVested = validStates.includes(currentStatus)

      const plots = await this.dbClient.plot_schedule.findMany({
        where: {
          proposal_id: proposalId,
          del_ts: null,
        },
        select: {
          schedule_id: true,
          plot_no: true,
          total_ror_area: true,
          previously_purchased_area: true,
          available_area: true,
          annexure_state: true,
          acq_status: true,
        },
      })

      let droppedCount = 0
      let annexureBCount = 0
      let zeroAreaCount = 0
      let eligibleCount = 0
      let eligibleAreaAcres = 0

      for (const p of plots) {
        const totalRor = Number(p.total_ror_area || 0)
        const prevPurchased = Number(p.previously_purchased_area || 0)
        const avail =
          p.available_area !== null && p.available_area !== undefined
            ? Number(p.available_area)
            : totalRor - prevPurchased

        if (p.acq_status === 'DROPPED') {
          droppedCount++
        } else if (p.annexure_state === 'B' || prevPurchased >= totalRor) {
          annexureBCount++
        } else if (avail <= 0) {
          zeroAreaCount++
        } else {
          eligibleCount++
          eligibleAreaAcres += avail
        }
      }

      return Ok({
        proposal_id: proposal.proposal_id,
        proposal_no: proposal.proposal_no,
        proposal_title: proposal.purpose_justification || proposal.proposal_no,
        mode_id: modeId,
        overall_status: currentStatus,
        required_state: requiredState,
        statutory_vested: statutoryVested,
        total_plots: plots.length,
        eligible_plots_count: eligibleCount,
        dropped_plots_count: droppedCount,
        annexure_b_plots_count: annexureBCount,
        zero_area_plots_count: zeroAreaCount,
        eligible_area_acres: Number(eligibleAreaAcres.toFixed(4)),
      })
    } catch (err: any) {
      console.error('[TriggerM3ClaimsUseCase.getEligibilityPreview] Error:', err)
      return Fail(`PREVIEW_FAILED: ${err.message || 'Unknown error'}`)
    }
  }

  /**
   * Atomically marks eligible plots as PUBLISHED, captures satellite freeze baseline,
   * creates publication record, and dispatches domain events.
   */
  async execute(dto: TriggerM3ClaimsDTO): Promise<Result<TriggerM3ClaimsResult>> {
    try {
      if (!dto.proposal_id) {
        return Fail('PROPOSAL_ID_REQUIRED: proposal_id must be specified')
      }

      const proposalId = dto.proposal_id
      const actor = dto.actor || 'system'

      const result = await this.transactionManager.runInTransaction(async (tx: any) => {
        // 1. Fetch proposal
        const proposal = await tx.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
        })

        if (!proposal) {
          throw new Error(`PROPOSAL_NOT_FOUND: Land acquisition proposal "${proposalId}" not found`)
        }

        const modeId = Number(proposal.acq_mode_id)
        const { requiredState, validStates, freezeTriggerEvent } =
          this.getStatutoryMilestoneRules(modeId)

        // 2. Validate statutory vesting milestone
        const currentStatus = proposal.overall_status || ''
        if (!validStates.includes(currentStatus)) {
          throw new Error(
            `PROPOSAL_NOT_STATUTORILY_VESTED: Proposal is at status "${currentStatus}". Statutory claims availability requires milestone "${requiredState}" or later.`
          )
        }

        // 3. Query all active plot schedules
        const allPlots = await tx.plot_schedule.findMany({
          where: {
            proposal_id: proposalId,
            del_ts: null,
          },
          orderBy: [{ mouza_lgd: 'asc' }, { plot_no: 'asc' }],
        })

        if (!allPlots || allPlots.length === 0) {
          throw new Error(`NO_PLOTS_FOUND: No active plot schedules found for proposal "${proposalId}"`)
        }

        // 4. Filter eligible plots under Contract C3 / BR-9:
        //    acq_status NOT IN ('DROPPED') && annexure_state != 'B' && available_area > 0
        let droppedCount = 0
        let annexureBCount = 0
        const eligiblePlots: typeof allPlots = []

        for (const p of allPlots) {
          const totalRor = Number(p.total_ror_area || 0)
          const prevPurchased = Number(p.previously_purchased_area || 0)
          const avail =
            p.available_area !== null && p.available_area !== undefined
              ? Number(p.available_area)
              : totalRor - prevPurchased

          if (p.acq_status === 'DROPPED') {
            droppedCount++
          } else if (p.annexure_state === 'B' || prevPurchased >= totalRor) {
            annexureBCount++
          } else if (avail > 0) {
            eligiblePlots.push(p)
          }
        }

        if (eligiblePlots.length === 0) {
          throw new Error(
            `NO_ELIGIBLE_PLOTS: No eligible plots found under Contract C3 / BR-9 (Total: ${allPlots.length}, Dropped: ${droppedCount}, Annexure B: ${annexureBCount})`
          )
        }

        const nowEpochTs = nowEpoch()
        const eligibleScheduleIds = eligiblePlots.map((p) => p.schedule_id)

        // 5. Update eligible plots to PUBLISHED
        await tx.plot_schedule.updateMany({
          where: {
            schedule_id: { in: eligibleScheduleIds },
          },
          data: {
            acq_status: 'PUBLISHED',
            updt_ts: nowEpochTs,
            updt_by: String(actor).slice(0, 10),
          },
        })

        // 6. Capture baseline satellite freeze snapshot in master.satellite_freeze
        const plotData = JSON.stringify(
          eligiblePlots.map((p) => ({
            plot_no: p.plot_no,
            mouza_lgd: p.mouza_lgd != null ? String(p.mouza_lgd) : null,
            to_be_acquired_area: p.to_be_acquired_area != null ? String(p.to_be_acquired_area) : null,
          }))
        )
        const imageryHash = crypto.createHash('sha256').update(plotData).digest('hex')
        const imageryPath = `/storage/satellite/${proposal.proposal_id}/${freezeTriggerEvent}.tif`
        const capturedTs = nowEpochTs

        try {
          await tx.satellite_freeze.upsert({
            where: {
              proposal_id_trigger_event: {
                proposal_id: proposal.proposal_id,
                trigger_event: freezeTriggerEvent,
              },
            },
            create: {
              proposal_id: proposal.proposal_id,
              trigger_event: freezeTriggerEvent,
              imagery_path: imageryPath,
              imagery_hash: imageryHash,
              captured_ts: capturedTs,
              created_by: String(actor).slice(0, 64),
            },
            update: {
              imagery_path: imageryPath,
              imagery_hash: imageryHash,
              captured_ts: capturedTs,
              created_by: String(actor).slice(0, 64),
            },
          })
        } catch (freezeErr: any) {
          // Defensive fallback for legacy chk_sf_event values if encountered
          if (freezeErr?.message?.includes('chk_sf_event') || freezeErr?.code === 'P2010') {
            const fallbackEvent = 'CBA_SEC_9'
            await tx.satellite_freeze.upsert({
              where: {
                proposal_id_trigger_event: {
                  proposal_id: proposal.proposal_id,
                  trigger_event: fallbackEvent,
                },
              },
              create: {
                proposal_id: proposal.proposal_id,
                trigger_event: fallbackEvent,
                imagery_path: imageryPath,
                imagery_hash: imageryHash,
                captured_ts: capturedTs,
                created_by: String(actor).slice(0, 64),
              },
              update: {
                imagery_path: imageryPath,
                imagery_hash: imageryHash,
                captured_ts: capturedTs,
                created_by: String(actor).slice(0, 64),
              },
            })
          } else {
            throw freezeErr
          }
        }

        // Update proposal freeze date
        await tx.acq_proposal.update({
          where: { proposal_id: proposal.proposal_id },
          data: {
            freeze_dt: new Date(),
            updt_ts: nowEpochTs,
            updt_by: String(actor).slice(0, 20),
            // Store M3 trigger notification details
            m3_notification_ref_no: dto.notificationRefNo || null,
            m3_notification_date: dto.notificationDate ? new Date(dto.notificationDate) : null,
            m3_notification_doc_id: dto.notificationDocumentId || null,
            m3_notification_authority: dto.notificationAuthority || null,
            m3_triggered_at: new Date(),
            m3_triggered_by: String(actor),
          },
        })

        // 7. Create or update publication record in claims.notification_publication
        const gazetteRef =
          proposal.gazette_s9_ref || proposal.state_la_ref || proposal.deed_reg_no || null
        const windowDays = 21
        const expiresTs = nowEpochTs + BigInt(windowDays * 24 * 60 * 60)

        const existingPub = await tx.$queryRaw<any[]>`
          SELECT publication_id FROM claims.notification_publication
          WHERE proposal_id = ${proposal.proposal_id}::uuid AND publication_type = 'CLAIM_INTAKE'
          LIMIT 1;
        `.catch(() => [] as any[])

        if (!existingPub || existingPub.length === 0) {
          await tx.$executeRaw`
            INSERT INTO claims.notification_publication (
              publication_type, entity_type, entity_id, proposal_id, window_days, published_ts, window_expires_ts, is_window_clear, gazette_ref
            ) VALUES (
              'CLAIM_INTAKE', ${CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}, ${proposal.proposal_id}::uuid, ${proposal.proposal_id}::uuid, ${windowDays}, ${nowEpochTs}, ${expiresTs}, false, ${gazetteRef}
            );
          `.catch((e: any) =>
            console.warn('[TriggerM3ClaimsUseCase] notification_publication insert notice:', e?.message)
          )
        } else {
          await tx.$executeRaw`
            UPDATE claims.notification_publication
            SET published_ts = ${nowEpochTs},
                window_expires_ts = ${expiresTs},
                is_window_clear = false,
                gazette_ref = COALESCE(${gazetteRef}, gazette_ref)
            WHERE proposal_id = ${proposal.proposal_id}::uuid AND publication_type = 'CLAIM_INTAKE';
          `.catch((e: any) =>
            console.warn('[TriggerM3ClaimsUseCase] notification_publication update notice:', e?.message)
          )
        }

        // 8. Emit domain events to EventBus outbox
        await EventBus.publish(
          {
            event_name: 'ACQUISITION_NOTIFIED',
            module: MODULE_CODES.LAND_SCHEDULE,
            entity_id: proposal.proposal_id,
            user_id: String(actor),
            data: {
              proposal_id: proposal.proposal_id,
              proj_cd: proposal.proj_cd,
              acq_mode_id: modeId,
              gazette_ref: gazetteRef,
              trigger_event: freezeTriggerEvent,
              actor,
            },
          },
          tx
        )

        await EventBus.publish(
          {
            event_name: 'PLOTS_RELEASED_TO_M3',
            module: MODULE_CODES.FORM_I_CLAIM,
            entity_id: proposal.proposal_id,
            user_id: String(actor),
            data: {
              proposal_id: proposal.proposal_id,
              released_plots_count: eligiblePlots.length,
              total_plots: allPlots.length,
              actor,
            },
          },
          tx
        )

        return {
          proposal_id: proposal.proposal_id,
          total_plots: allPlots.length,
          eligible_plots_count: eligiblePlots.length,
          dropped_plots_count: droppedCount,
          annexure_b_plots_count: annexureBCount,
          satellite_freeze_captured: true,
          publication_created: true,
          status: 'PUBLISHED' as const,
        }
      })

      // 9. Dispatch background job to update checklist context
      const activeTenantContext = dto.tenantContext ?? getTenantTransactionContext()
      const resolvedTenantContext: TenantTransactionContext = {
        tenant_id: activeTenantContext?.tenant_id || dto.tenantId || (dto as any).tenant_id || 'DEFAULT_TENANT',
        user_id: activeTenantContext?.user_id || String(dto.userId ?? dto.actor ?? 'system'),
        access_mode: activeTenantContext?.access_mode || 'worker',
      }

      const dispatchSync = async () => {
        await jobDispatcher.dispatchTenant(
          'syncChecklistContext',
          { entityId: proposalId },
          { ...resolvedTenantContext, access_mode: 'worker' }
        )
      }

      const dispatchPromise = !activeTenantContext?.tenant_id
        ? runWithRequestContext(
            {
              tenantId: resolvedTenantContext.tenant_id,
              userId: resolvedTenantContext.user_id,
              accessMode: 'worker',
            },
            dispatchSync
          )
        : dispatchSync()

      dispatchPromise.catch((err) =>
        console.error('[TriggerM3ClaimsUseCase] syncChecklistContext dispatch failed:', err)
      )

      return Ok(result)
    } catch (err: any) {
      console.error('[TriggerM3ClaimsUseCase.execute] Error:', err)
      return Fail(err.message || 'Trigger M3 Claims failed')
    }
  }
}

export const triggerM3ClaimsUseCase = new TriggerM3ClaimsUseCase()
