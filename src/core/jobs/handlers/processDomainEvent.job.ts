import { processNotificationEvent } from './processNotificationEvent.job'
import { invalidateContextualDocumentsHandler } from './invalidateContextualDocuments.job'
import { onDisbursementCompletedReaction } from './onDisbursementCompleted.reaction'
import { onClaimPaymentEligibleReaction } from './onClaimPaymentEligible.reaction'
import { Result } from '@/core/result/Result'
import { Audit } from '@/core/audit/services/AuditService'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { randomUUID } from 'crypto'

export interface DomainEventHandlerResult {
  handled: boolean
  action: string
  details?: any
}

type DomainEventHandler = (payload: any) => Promise<DomainEventHandlerResult>

// Standard fallback audit handler for lifecycle/informational events
const createAuditHandler = (defaultAction: string): DomainEventHandler => {
  return async (payload: any): Promise<DomainEventHandlerResult> => {
    try {
      await Audit.logCustomAction({
        activity: `Domain event processed: ${payload.event_name || defaultAction}`,
        userId: String(payload.user_id || 'system'),
      })
    } catch {}
    return { handled: true, action: defaultAction }
  }
}

const handleCensusLockedReaction: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  await Audit.logCustomAction({
    activity: `Domain event processed: CENSUS_LOCKED for family ${payload.entity_id || payload.paf_id || ''}`,
    userId: String(payload.user_id || 'system'),
  }).catch(() => {})

  const proposalId = String(payload.data?.proposal_id || payload.proposal_id || '')
  const pafId = String(payload.entity_id || payload.data?.paf_id || payload.paf_id || '')

  const details: Record<string, unknown> = {}

  if (proposalId) {
    try {
      const {
        rnrPayrollRepository,
        populateRnrPayrollLinesUseCase,
        generateVulnerabilityLinesUseCase,
      } = await import('@/infrastructure/di/modules/finance.di')

      const activePayroll =
        (await rnrPayrollRepository
          .findByProposalAndState?.(proposalId, 'DRAFTING')
          .catch(() => null)) ?? null

      if (!activePayroll) {
        // No draft R&R payroll exists yet for this proposal. The census is still
        // locked and remains available; the payroll builder picks the family up
        // on its next populate call. Recorded rather than swallowed.
        details.rnr_payroll = 'NO_DRAFTING_PAYROLL'
      } else {
        // Contract C10b: materialize entitlement lines for every locked family
        // on this proposal. Idempotent per paf_id, so replays and the per-family
        // nature of CENSUS_LOCKED cannot duplicate lines.
        const populated = await populateRnrPayrollLinesUseCase.execute({
          payroll_id: activePayroll.id,
        })

        if (populated.isFailure) {
          console.error(
            '[handleCensusLockedReaction] Failed to populate R&R payroll lines:',
            populated.error
          )
          details.lines_created = 0
          details.populate_error = populated.error
        } else {
          details.lines_created = populated.value.lines_created
          details.families_processed = populated.value.families_processed
          details.families_skipped = populated.value.families_skipped ?? 0
          details.vulnerability_lines = populated.value.lines.filter(
            (l: any) => l.vulnerability_flag != null
          ).length
        }
      }
    } catch (err: any) {
      console.error('[handleCensusLockedReaction] Error priming R&R payroll:', err?.message)
      details.error = err?.message ?? 'UNKNOWN'
    }
  } else {
    details.rnr_payroll = 'NO_PROPOSAL_ID_IN_EVENT'
  }

  return { handled: true, action: 'CENSUS_LOCKED_RNR_PRIMED', details }
}

const handleRnrAwardPublishedReaction: DomainEventHandler = async (
  payload: any
): Promise<DomainEventHandlerResult> => {
  const data = payload?.data || payload?.payload || payload || {}
  const payrollId = String(
    data.payroll_id || payload?.payroll_id || payload?.entity_id || ''
  ).trim()
  const proposalId = String(data.proposal_id || payload?.proposal_id || '').trim()
  const projCd = String(data.proj_cd || payload?.proj_cd || '').trim()
  const awardNo = String(data.award_no || payload?.award_no || '').trim()
  const actorId = String(
    payload?.user_id || data.user_id || data.published_by || 'system'
  ).trim()

  await Audit.logCustomAction({
    activity: `Domain event processed: RNR_AWARD_PUBLISHED for payroll ${payrollId || 'unknown'} (${awardNo || 'no award'})`,
    userId: actorId,
  }).catch(() => {})

  const details: Record<string, unknown> = {
    payroll_id: payrollId,
    proposal_id: proposalId || null,
    proj_cd: projCd || null,
    award_no: awardNo || null,
  }

  if (!payrollId) {
    return {
      handled: true,
      action: 'RNR_AWARD_PUBLISHED_SKIPPED_NO_PAYROLL_ID',
      details,
    }
  }

  try {
    const { populateResettlementCandidatesUseCase } = await import(
      '@/infrastructure/di/modules/finance.di'
    )
    const res = await populateResettlementCandidatesUseCase.execute({
      payroll_id: payrollId,
      proposal_id: proposalId || undefined,
      proj_cd: projCd || undefined,
      award_no: awardNo || undefined,
      actor_id: actorId,
    })

    if (res.isFailure) {
      console.warn(
        `[handleRnrAwardPublishedReaction] Candidate population failed for payroll ${payrollId}:`,
        res.error
      )
      details.candidate_population_error = res.error
      return {
        handled: true,
        action: 'RNR_AWARD_PUBLISHED_CANDIDATE_POPULATION_FAILED',
        details,
      }
    }

    details.inserted_count = res.value.inserted_count
    details.updated_count = res.value.updated_count
    details.skipped_count = res.value.skipped_count
    details.candidate_paf_ids = res.value.candidate_paf_ids
  } catch (err: any) {
    console.error(
      '[handleRnrAwardPublishedReaction] Error populating resettlement candidates:',
      err?.message
    )
    details.error = err?.message ?? 'UNKNOWN'
  }

  return {
    handled: true,
    action: 'RNR_AWARD_PUBLISHED_CANDIDATES_POPULATED',
    details,
  }
}

const handlePlotsReleasedToM3Reaction: DomainEventHandler = async (
  payload: any
): Promise<DomainEventHandlerResult> => {
  const proposalId = String(
    payload?.data?.proposal_id ||
      payload?.data?.proposalId ||
      payload?.proposal_id ||
      payload?.entity_id ||
      ''
  )
  const actor = String(payload?.data?.actor || payload?.user_id || 'system')

  await Audit.logCustomAction({
    activity: `Domain event processed: PLOTS_RELEASED_TO_M3 for proposal ${proposalId || 'unknown'}`,
    userId: actor,
  }).catch(() => {})

  const details: Record<string, unknown> = { proposal_id: proposalId }

  if (!proposalId) {
    return {
      handled: true,
      action: 'PLOTS_RELEASED_TO_M3_AUDITED',
      details: { ...details, status: 'NO_PROPOSAL_ID' },
    }
  }

  try {
    const {
      claimRepository,
      populateShareRegisterUseCase,
      lockShareRegisterUseCase,
    } = await import('@/infrastructure/di/modules/land.di')

    // Ensure M3 claim intake notice exists if not yet created (idempotent).
    const gazetteRef = payload?.data?.gazette_ref ? String(payload.data.gazette_ref) : null
    await claimRepository?.ensureClaimIntakePublication?.(proposalId, gazetteRef).catch(() => {})

    // Idempotently materialize M3 claims.share_register rows for eligible published plots
    // (critical when emitted by TriggerM3ClaimsUseCase without prior Populate/Lock calls).
    // Note: Do NOT invoke TriggerM3ClaimsUseCase here — it is an emitter of PLOTS_RELEASED_TO_M3.
    let shouldAttemptLock = true
    if (populateShareRegisterUseCase?.execute) {
      const populated = await populateShareRegisterUseCase.execute({
        proposal_id: proposalId,
        actor,
      })
      if (populated?.isFailure) {
        shouldAttemptLock = false
        details.populate_status = 'SKIPPED_OR_FAILED'
        details.populate_warning = populated.error
      } else if (populated?.isSuccess && populated.value) {
        details.share_register_created = populated.value.created_count
        details.share_register_total = populated.value.total_entries
      }
    }

    if (shouldAttemptLock && lockShareRegisterUseCase?.execute) {
      const locked = await lockShareRegisterUseCase.execute({
        proposal_id: proposalId,
        actor,
      })
      if (locked?.isFailure) {
        details.lock_status = 'DEFERRED_OR_EMPTY'
        details.lock_warning = locked.error
      } else if (locked?.isSuccess && locked.value) {
        details.share_register_locked = true
        details.locked_count = locked.value.locked_count
      }
    }
  } catch (err: any) {
    console.error('[handlePlotsReleasedToM3Reaction] Error syncing M3 share register:', err?.message)
    details.sync_warning = err?.message ?? 'UNKNOWN'
  }

  return {
    handled: true,
    action: 'PLOTS_RELEASED_TO_M3_SYNCED',
    details,
  }
}

const handlePoolThresholdMetReaction: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  await Audit.logCustomAction({
    activity: `Domain event processed: POOL_THRESHOLD_MET for pool ${payload.entity_id || payload.pool_id || ''}`,
    userId: String(payload.user_id || 'system'),
  }).catch(() => {})

  // Safety-net synchronization of pool flags
  try {
    const { poolThresholdCheckJob } = await import('./poolThresholdCheck.job')
    await poolThresholdCheckJob(payload).catch(() => {})
  } catch {}

  // Dispatch notification to Colliery Manager
  try {
    await processNotificationEvent({
      recipient_role: 'colliery_manager',
      channel: 'IN_APP',
      title: 'Nominee Pool Threshold Met',
      message: `Nominee pool ${payload.entity_id || payload.pool_id || ''} reached 2.0 acres. Ready for nomination.`,
      entity_id: payload.entity_id || payload.pool_id,
      module: 'employment',
    } as any).catch(() => {})
  } catch {}

  return { handled: true, action: 'POOL_THRESHOLD_MET_DISPATCHED' }
}

const handleEmploymentAppointedReaction: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  const applicationId = String(
    payload?.application_id || payload?.entity_id || payload?.data?.application_id || ''
  ).trim()
  const jobCode = String(payload?.job_code || payload?.data?.job_code || payload?.appointment_order_no || '').trim()
  const nomineeName = String(payload?.nominee_name || payload?.data?.nominee_name || '').trim()
  const projCd = String(payload?.proj_cd || payload?.data?.proj_cd || '').trim()
  const actorId = String(payload?.user_id || payload?.data?.user_id || 'system').trim()

  // 1. Audit log (preserve existing behavior)
  await Audit.logCustomAction({
    activity: `Domain event processed: EMPLOYMENT_APPOINTED for application ${applicationId || 'unknown'} (job: ${jobCode || 'none'})`,
    userId: actorId,
  }).catch(() => {})

  // 2. Dispatch notification to Area Finance Manager and GM LRE — statutory record of job consumption
  try {
    await processNotificationEvent({
      recipient_role: 'area_finance_manager',
      channel: 'IN_APP',
      title: 'Employment Appointment — BR-02 XOR Burn Trigger',
      message: `Nominee ${nomineeName || 'unnamed'} appointed to ${jobCode || 'position'} on application ${applicationId}. Employment entitlement consumed per BR-02; check monetary-in-lieu XOR status on linked land share.`,
      entity_id: applicationId,
      module: 'employment',
    } as any).catch(() => {})
  } catch {}

  // 3. Trigger M2 mutation loop closure notification — appointed nominee's land share may now be mutated to ECL
  try {
    await processNotificationEvent({
      recipient_role: 'area_land_officer',
      channel: 'IN_APP',
      title: 'Employment Appointed — Verify Mutation Loop Closure',
      message: `Employment appointment ${jobCode} for ${nomineeName || 'unnamed'} (${applicationId}). Verify master.mutation_share status for linked land share to close M10→M2 prior-purchase loop.`,
      entity_id: applicationId,
      module: 'land_acquisition',
    } as any).catch(() => {})
  } catch {}

  // 4. Publish downstream event for M3/M4 settlement — job consumed affects compensation/R&R line status
  try {
    const { EventBus } = await import('@/core/notifications/EventBus')
    await EventBus.publish({
      event_name: 'EMPLOYMENT_JOB_CONSUMED',
      module: 'employment',
      entity_id: applicationId,
      user_id: actorId,
      data: {
        application_id: applicationId,
        job_code: jobCode,
        nominee_name: nomineeName,
        proj_cd: projCd,
        consumed_at: new Date().toISOString(),
      },
    }).catch(() => {})
  } catch {}

  return {
    handled: true,
    action: 'EMPLOYMENT_APPOINTED_DISPATCHED',
    details: { application_id: applicationId, job_code: jobCode, proj_cd: projCd },
  }
}

const handleProjectLimitRevisedReaction: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  await Audit.logCustomAction({
    activity: `Domain event processed: PROJECT_LIMIT_REVISED for project ${payload.entity_id || payload.project_id || ''}`,
    userId: String(payload.user_id || 'system'),
  }).catch(() => {})

  const projectId = String(payload.entity_id || payload.project_id || payload.data?.project_id || '')
  if (!projectId) {
    return { handled: true, action: 'PROJECT_LIMIT_REVISED_SKIPPED_NO_PROJECT_ID' }
  }

  try {
    const { db } = await import('@/lib/db')
    const { projectRepository } = await import('@/infrastructure/di/modules/project.di')
    const { acqProposalRepository, projectLimitService } = await import('@/infrastructure/di/modules/proposal.di')
    const { workflowSpineEngine } = await import('@/infrastructure/di/modules/workflow.di')

    const project = await projectRepository.findById(projectId)
    if (!project) {
      return { handled: true, action: 'PROJECT_NOT_FOUND' }
    }

    const breachedProposals = await db.acq_proposal.findMany({
      where: {
        proj_cd: projectId,
        overall_status: 'LIMIT_BREACHED',
      },
      select: { proposal_id: true },
    })

    let transitionedCount = 0

    for (const row of breachedProposals) {
      const proposal = await acqProposalRepository.findById(row.proposal_id)
      if (!proposal) continue

      const limitCheck = await projectLimitService.checkProposalLimits(project, proposal)
      if (limitCheck.isSuccess && !limitCheck.value?.isLimitBreached) {
        proposal.approveBoardDeviation('SYSTEM')
        await acqProposalRepository.save(proposal).catch(() => {})

        await db.acq_proposal.update({
          where: { proposal_id: row.proposal_id },
          data: {
            overall_status: 'AREA_VETTING',
            updt_ts: Math.floor(Date.now() / 1000),
            updt_by: 'SYSTEM',
          },
        }).catch(() => {})

        const proc = await db.process.findFirst({
          where: { entity_id: row.proposal_id },
          select: { id: true },
        })
        if (proc) {
          await workflowSpineEngine.route({
            processId: proc.id,
            action: 'FORWARD',
            toState: 'AREA_VETTING',
            actorId: 1,
            actorRoles: ['System Automation'],
            justification: 'Automated stage progression: Project limit revision resolved breach',
          }).catch((err: any) => {
            console.warn(`[handleProjectLimitRevisedReaction] Spine route warning:`, err?.message)
          })
        }

        transitionedCount++
      }
    }

    return {
      handled: true,
      action: 'PROJECT_LIMIT_REVISED_REEVALUATED',
      details: { transitionedCount, totalBreached: breachedProposals.length },
    }
  } catch (err: any) {
    console.error('[handleProjectLimitRevisedReaction] Error during limit re-evaluation:', err)
    return { handled: true, action: 'PROJECT_LIMIT_REVISED_ERROR', details: err?.message }
  }
}

const handleChecklistItemSubmitted: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  const chkId = String(payload.data?.chk_id || payload.chk_id || '')
  const checkableType = String(payload.data?.checkable_type || payload.checkable_type || payload.module || '')
  const checkableId = String(payload.data?.checkable_id || payload.checkable_id || payload.entity_id || '')
  const userId = String(payload.user_id || 'system')

  try {
    await Audit.logCustomAction({
      activity: `Domain event processed: CHECKLIST_ITEM_SUBMITTED for item ${chkId} on ${checkableType}:${checkableId}`,
      userId,
    })
  } catch {}

  // Checklist submission is a workflow input, not merely an audit event. The
  // flow must explicitly opt in through metadata; this prevents an arbitrary
  // checklist event from choosing a state transition.
  let routeAction: string | undefined
  try {
    if (checkableType && checkableId) {
      const [{ workflowSpineEngine }, { db }] = await Promise.all([
        import('@/infrastructure/di/modules/workflow.di'),
        import('@/lib/db'),
      ])
      const process = await db.process.findFirst({
        where: { entity_type: checkableType, entity_id: checkableId },
      })
      if (process) {
        const flow = workflowSpineEngine.getFlow(String(process.flow_code))
        const autoAdvance = flow?.metadata?.autoAdvanceOnChecklist === true
        const candidates = (flow?.transitions || []).filter(
          (edge: any) =>
            edge.from === process.state &&
            (edge.guards?.includes('ChecklistFullySatisfiedGuard') ||
              edge.guards?.includes('checklistComplete'))
        )
        if (autoAdvance && candidates.length === 1) {
          const edge = candidates[0]
          const routed = await workflowSpineEngine.route({
            processId: String(process.id),
            action: edge.action,
            toState: edge.to,
            actorId: Number(userId) || 1,
            actorRoles: ['System Automation'],
            justification: 'Checklist submission satisfied the configured workflow gate automatically.',
            meta: { sourceEvent: 'CHECKLIST_ITEM_SUBMITTED', chkId },
          })
          if (routed.isSuccess) routeAction = `WORKFLOW_AUTO_ADVANCED:${edge.to}`
        }
      }
    }
  } catch (err: any) {
    console.warn('[handleChecklistItemSubmitted] Workflow auto-advance warning:', err?.message)
  }

  return {
    handled: true,
    action: routeAction || 'CHECKLIST_ITEM_SUBMITTED_LOGGED',
    details: { chkId, checkableType, checkableId },
  }
}

const handleChecklistStageSatisfied: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  const stageCode = String(payload.data?.stage_code || payload.stage_code || '')
  const checkableType = String(
    payload.data?.checkable_type ||
      payload.data?.entity_type ||
      payload.checkable_type ||
      payload.entity_type ||
      payload.module ||
      ''
  )
  const checkableId = String(
    payload.data?.checkable_id ||
      payload.data?.entity_id ||
      payload.checkable_id ||
      payload.entity_id ||
      ''
  )
  const userId = String(payload.user_id || payload.data?.user_id || 'system')

  try {
    await Audit.logCustomAction({
      activity: `Domain event processed: CHECKLIST_STAGE_SATISFIED for stage ${stageCode} on ${checkableType}:${checkableId}`,
      userId,
    })
  } catch {}

  return {
    handled: true,
    action: 'CHECKLIST_STAGE_SATISFIED_LOGGED',
    details: { stageCode, checkableType, checkableId },
  }
}

const handleDocumentLifecycleSync: DomainEventHandler = async (payload: any): Promise<DomainEventHandlerResult> => {
  const data = payload?.payload || payload?.data || payload
  const eventName = payload?.event_name || payload?.eventName || payload?.data?.event_name || ''
  const instanceId = String(data.instanceId || data.document_instance_id || payload.entity_id || '')
  const templateCode = String(data.templateCode || data.template_code || '')
  const applicationId = String(data.applicationId || data.application_id || payload.entity_id || '')
  const checkableType = data.checkableType || data.checkable_type || payload.module_code
  const reason = data.reason || data.comment || ''

  let action: 'VOIDED' | 'DELETED' | 'REVISION_REQUESTED' = 'VOIDED'
  if (eventName.includes('REVISION') || data.action === 'REVISION_REQUESTED') {
    action = 'REVISION_REQUESTED'
  } else if (eventName.includes('DELETED') || data.action === 'DELETED') {
    action = 'DELETED'
  }

  await Audit.logCustomAction({
    activity: `Domain event processed: ${eventName || `DOCUMENT_${action}`} for document instance ${instanceId}`,
    userId: String(payload.user_id || data.actorId || 'system'),
  }).catch(() => {})

  if (action === 'REVISION_REQUESTED') {
    await Audit.updateRecord(
      'document_instance',
      'UPDATE',
      { document_instance_id: instanceId },
      { status: 'IN_REVIEW' },
      { status: 'REVISION_REQUESTED', rejection_reason: reason },
      String(payload.user_id || data.actorId || 'system')
    ).catch(() => {})

    try {
      const { EventBus } = await import('@/core/notifications/EventBus')
      await EventBus.publish({
        event_name: 'CHECKLIST_UPDATED',
        module: checkableType || MODULE_CODES.DOCUMENT_ENGINE,
        entity_id: applicationId,
        user_id: String(payload.user_id || data.actorId || 'system'),
        data: {
          instanceId,
          templateCode,
          action: 'REVISION_REQUESTED',
          timestamp: Date.now(),
        },
      }).catch(() => {})
    } catch {}
  }

  try {
    const { generatedDocumentChecklistAdapter } = await import('@/infrastructure/di/modules/core.di')
    await generatedDocumentChecklistAdapter.syncDocumentLifecycleToChecklist({
      instanceId,
      templateCode,
      applicationId,
      action,
      reason,
      checkableType,
    })
  } catch (err: any) {
    console.warn(`[handleDocumentLifecycleSync] Error syncing document ${instanceId} lifecycle to checklist:`, err?.message)
  }

  return { handled: true, action: `DOCUMENT_${action}_SYNCED_TO_CHECKLIST` }
}

export const domainEventRegistry: Record<string, DomainEventHandler> = {
  // Acquisition & Milestones
  ACQUISITION_NOTIFIED: async (payload: any) => {
    const proposalId = String(payload.entity_id || payload.data?.proposalId || payload.payload?.proposalId || '')
    const actor = String(payload.user_id || payload.data?.actor || 'system')
    if (proposalId) {
      const { satelliteFreezeService } = await import('@/modules/land-acquisition/services/SatelliteFreezeService')
      const triggerEvent = payload.data?.trigger_event || 'CBA_SEC_9'
      await satelliteFreezeService.captureFreezeSnapshot(proposalId, triggerEvent, actor).catch(() => {})

      const { claimRepository } = await import('@/infrastructure/di/modules/land.di')
      const gazetteRef = payload.data?.gazette_ref ? String(payload.data.gazette_ref) : null
      await claimRepository.ensureClaimIntakePublication?.(proposalId, gazetteRef).catch(() => {})

      const { workflowSpineEngine } = await import('@/infrastructure/di/modules/workflow.di')
      await workflowSpineEngine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: proposalId,
        flowCode: 'PAF_CENSUS',
        initialState: 'PAF_REGISTRATION',
        claimedBy: Number(actor) || null,
      }).catch((err) => {
        console.error('[processDomainEvent.job] PAF census fork failed:', err)
      })
    }
    return { handled: true, action: 'FORK_TRACKS_INITIALIZED' }
  },

  POSSESSION_VERIFIED: async (payload: any) => {
    const data = payload?.data || payload?.payload || {}
    const proposalId = String(
      data?.proposal_id ||
        payload?.proposal_id ||
        data?.proposalId ||
        payload?.proposalId ||
        payload?.entity_id ||
        ''
    ).trim()
    const actor = String(data?.actor || payload?.actor || payload?.user_id || 'system')

    if (!proposalId) {
      console.warn('[processDomainEvent.job] POSSESSION_VERIFIED missing proposal_id/entity_id:', payload)
      await Audit.logCustomAction({
        activity: 'POSSESSION_MILESTONE_SYNC_SKIPPED: Missing proposal_id in POSSESSION_VERIFIED payload',
        userId: actor,
      }).catch(() => {})
      return {
        handled: false,
        action: 'POSSESSION_MILESTONE_MISSING_PROPOSAL_ID',
      }
    }

    const deedRef = data?.deed_reference ?? payload?.deed_reference
    const collectorMemoNo = data?.collector_memo_no ?? payload?.collector_memo_no
    const formIvInstanceId = data?.form_iv_instance_id ?? payload?.form_iv_instance_id
    const handoverType = data?.handover_type ?? payload?.handover_type ?? 'PHYSICAL'
    const possessionId = data?.possession_id ?? payload?.possession_id ?? payload?.entity_id ?? ''
    const referenceNo =
      (deedRef ? String(deedRef) : undefined) ||
      (collectorMemoNo ? String(collectorMemoNo) : undefined) ||
      (formIvInstanceId ? String(formIvInstanceId) : undefined)
    const remarks = `Possession locked (${handoverType}) by ${actor}${
      possessionId ? ` [Record: ${possessionId}]` : ''
    }${referenceNo ? ` [Ref: ${referenceNo}]` : ''}`

    try {
      const { manualMilestoneService } = await import('@/core/workflow/services/ManualMilestoneService')
      const res = await manualMilestoneService.recordMilestone({
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        milestone_type: 'POSSESSION_TAKEN',
        reference_no: referenceNo,
        milestone_date: new Date(),
        outcome: 'COMPLETED',
        remarks,
        user_id: 'system',
      })

      if (!res.isSuccess) {
        console.warn(
          `[processDomainEvent.job] POSSESSION_VERIFIED milestone sync failed for proposal ${proposalId}: ${res.error}`
        )
        await Audit.logCustomAction({
          activity: `POSSESSION_MILESTONE_SYNC_FAILED: Proposal ${proposalId} (${res.error})`,
          userId: actor,
        }).catch(() => {})
        return {
          handled: false,
          action: 'POSSESSION_MILESTONE_SYNC_FAILED',
          details: { proposal_id: proposalId, error: res.error },
        }
      }

      return {
        handled: true,
        action: 'POSSESSION_MILESTONE_SYNCED',
        details: {
          proposal_id: proposalId,
          milestone_type: 'POSSESSION_TAKEN',
          reference_no: referenceNo ?? null,
        },
      }
    } catch (err: any) {
      console.error(
        `[processDomainEvent.job] POSSESSION_VERIFIED milestone sync threw for proposal ${proposalId}:`,
        err
      )
      await Audit.logCustomAction({
        activity: `POSSESSION_MILESTONE_SYNC_ERROR: Proposal ${proposalId} (${err?.message || String(err)})`,
        userId: actor,
      }).catch(() => {})
      return {
        handled: false,
        action: 'POSSESSION_MILESTONE_SYNC_FAILED',
        details: { proposal_id: proposalId, error: err?.message || String(err) },
      }
    }
  },

  MOUZA_ADDED_TO_PROJECT: createAuditHandler('MOUZA_ATTACHED'),
  FORM_XXII_APPROVED: createAuditHandler('FORM_XXII_APPROVED'),
  MILESTONE_PROGRESSION_COMPLETED: createAuditHandler('MILESTONE_PROGRESSION_COMPLETED'),
  PLOTS_RELEASED_TO_M3: handlePlotsReleasedToM3Reaction,

  // Compensation & Claims
  COMPENSATION_AWARD_PUBLISHED: async (payload: any) => {
    await invalidateContextualDocumentsHandler(payload).catch(() => {})
    try {
      await processNotificationEvent({
        recipient_role: 'area_land_officer',
        channel: 'IN_APP',
        title: 'Compensation Award Published - Possession Unlock Advisory',
        message: `Compensation award published for proposal/payroll ${payload.entity_id || payload.payroll_id || ''}. Statutory notice active; possession handover advisory triggered.`,
        entity_id: payload.entity_id || payload.payroll_id,
        module: 'possession',
      } as any).catch(() => {})
    } catch {}
    // Gap 5: Wire FORM_XI (Preliminary Award Statement) generation per payee on AwardPublished
    try {
      const payrollId = payload.entity_id || payload.data?.payroll_id
      const awardNo = payload.data?.award_no
      const userId = payload.user_id ? String(payload.user_id) : 'system'
      if (payrollId) {
        const { db } = await import('@/lib/db')
        const lines = await db.compensation_payroll_line.findMany({
          where: { payroll_id: payrollId },
          select: {
            id: true,
            landowner_name: true,
            plot_reference: true,
            total_award: true,
          },
        })
        for (const line of lines) {
          const instanceId = randomUUID()
          await db.document_instance.create({
            data: {
              document_instance_id: instanceId,
              template_code: 'FORM_XI',
              application_id: line.id,
              context_id: payrollId,
              context_type: 'proposal',
              status: 'DRAFT',
              form_data: {
                landowner_name: line.landowner_name,
                plot_reference: line.plot_reference,
                total_award: line.total_award?.toString(),
                award_no: awardNo,
                payee_id: line.id,
                payee_pan_hash: null,
              },
              entry_by: userId,
            },
          })
          const { generateDocumentInstanceUseCase } = await import('@/infrastructure/di/modules/document-engine.di')
          await generateDocumentInstanceUseCase.execute({
            instanceId,
            userId,
          }).catch((err: any) =>
            console.warn(
              `[COMPENSATION_AWARD_PUBLISHED] FORM_XI generation queued failed for line ${line.id}:`,
              err.message
            )
          )
        }
      }
    } catch (err: any) {
      console.warn('[COMPENSATION_AWARD_PUBLISHED] FORM_XI generation setup failed:', err.message)
    }
    return { handled: true, action: 'AWARD_REACTIONS_COMPLETED' }
  },

  AWARD_PUBLISHED: async (payload: any) => {
    await invalidateContextualDocumentsHandler(payload).catch(() => {})
    try {
      await processNotificationEvent({
        recipient_role: 'area_land_officer',
        channel: 'IN_APP',
        title: 'Compensation Award Published - Possession Unlock Advisory',
        message: `Compensation award published for proposal/payroll ${payload.entity_id || payload.payroll_id || ''}. Statutory notice active; possession handover advisory triggered.`,
        entity_id: payload.entity_id || payload.payroll_id,
        module: 'possession',
      } as any).catch(() => {})
    } catch {}
    return { handled: true, action: 'AWARD_REACTIONS_COMPLETED' }
  },

  RNR_PAYROLL_APPROVED: createAuditHandler('RNR_PAYROLL_APPROVED'),
  RNR_AWARD_PUBLISHED: handleRnrAwardPublishedReaction,
  COMPENSATION_WINDOW_EXPIRED: createAuditHandler('COMPENSATION_WINDOW_EXPIRED'),
  CLAIM_WINDOW_CLEARED: createAuditHandler('CLAIM_WINDOW_CLEARED'),
  CLAIM_SUBMITTED: createAuditHandler('CLAIM_SUBMITTED'),
  CLAIM_TITLE_CLEARED: createAuditHandler('CLAIM_TITLE_CLEARED'),

  PLOT_PRIOR_PURCHASE_TAGGED: async (payload: any) => {
    await invalidateContextualDocumentsHandler(payload, true).catch(() => {});
    return { handled: true, action: 'DOCUMENTS_VOIDED_AND_CHECKLIST_SYNCED' };
  },

  CLAIM_PAYMENT_ELIGIBLE: async (payload: any) => {
    await onClaimPaymentEligibleReaction(payload).catch(() => {})
    return { handled: true, action: 'CLAIM_PAYMENT_ELIGIBLE' }
  },

  CLAIM_STATE_CHANGED: async (payload: any) => {
    if (
      payload?.data?.state === CLAIM_STATES.PAYMENT_ELIGIBLE ||
      payload?.data?.new_state === CLAIM_STATES.PAYMENT_ELIGIBLE ||
      payload?.state === CLAIM_STATES.PAYMENT_ELIGIBLE
    ) {
      await onClaimPaymentEligibleReaction(payload).catch(() => {})
    }
    return { handled: true, action: 'CLAIM_STATE_CHANGED' }
  },

  // Disbursement
  DISBURSEMENT_ORDER_APPROVED: createAuditHandler('DISBURSEMENT_ORDER_APPROVED'),
  DISBURSEMENT_RELEASED: createAuditHandler('DISBURSEMENT_RELEASED'),
  DISBURSEMENT_COMPLETED: async (payload: any) => {
    await onDisbursementCompletedReaction(payload).catch(() => {})
    return { handled: true, action: 'XOR_REVOCATION_AND_CLAIMS_PAID' }
  },
  DISBURSEMENT_SETTLED: async (payload: any) => {
    await onDisbursementCompletedReaction(payload).catch(() => {})
    return { handled: true, action: 'XOR_REVOCATION_AND_CLAIMS_PAID' }
  },
  DISBURSEMENT_TRIBUNAL_TRANSFORMED: createAuditHandler('DISBURSEMENT_TRIBUNAL_TRANSFORMED'),

  // PAF & R&R
  PafCensusLockedEvent: handleCensusLockedReaction,
  CENSUS_LOCKED: handleCensusLockedReaction,
  PAF_CENSUS_LOCKED: handleCensusLockedReaction,
  PafRegistered: createAuditHandler('PAF_REGISTERED'),
  PafSubmitted: createAuditHandler('PAF_SUBMITTED'),
  PafVerified: createAuditHandler('PAF_VERIFIED'),
  PafLocked: handleCensusLockedReaction,

  // Nominee Pool & Employment
  POOL_THRESHOLD_MET: handlePoolThresholdMetReaction,
  NOMINATION_SUBMITTED: createAuditHandler('NOMINATION_SUBMITTED'),
  NOMINEE_APPOINTED: createAuditHandler('NOMINEE_APPOINTED'),
  EMPLOYMENT_APPOINTED: handleEmploymentAppointedReaction,
  employmentAppointed: handleEmploymentAppointedReaction,

  // Proposal Lifecycle
  PROPOSAL_CREATED: createAuditHandler('PROPOSAL_CREATED'),
  PROPOSAL_SUBMITTED: createAuditHandler('PROPOSAL_SUBMITTED'),
  PROPOSAL_STATE_TRANSITIONED: createAuditHandler('PROPOSAL_STATE_TRANSITIONED'),
  PROPOSAL_RETURNED: async (payload: any) => {
    await invalidateContextualDocumentsHandler(payload).catch(() => {})
    return { handled: true, action: 'DOCUMENTS_VOIDED_AND_CHECKLIST_SYNCED' }
  },
  PROPOSAL_APPROVED: createAuditHandler('PROPOSAL_APPROVED'),
  PROPOSAL_REJECTED: createAuditHandler('PROPOSAL_REJECTED'),
  PROPOSAL_CANCELLED: createAuditHandler('PROPOSAL_CANCELLED'),
  PROPOSAL_BOARD_APPROVED: createAuditHandler('PROPOSAL_BOARD_APPROVED'),
  PROJECT_LIMIT_REVISED: handleProjectLimitRevisedReaction,
  PROPOSAL_LIMIT_BREACHED: createAuditHandler('PROPOSAL_LIMIT_BREACHED'),

  // Project Lifecycle
  PROJECT_CREATED: createAuditHandler('PROJECT_CREATED'),
  PROJECT_UPDATED: createAuditHandler('PROJECT_UPDATED'),
  PROJECT_DELETED: createAuditHandler('PROJECT_DELETED'),
  PROJECT_BASELINE_LOCKED: createAuditHandler('PROJECT_BASELINE_LOCKED'),
  PROJECT_LOCKED: createAuditHandler('PROJECT_LOCKED'),

  // Workflow & Sections
  WORKFLOW_ROUTE_CHANGED: async (payload: any) => {
    // Notify-only event; connects to audit & SSE stream.
    // Routing correctness NEVER rides events (router is synchronous in-tx); events notify only (DEC-40).
    try {
      await Audit.logCustomAction({
        activity: `Workflow route changed: ${payload.data?.action_type || 'ROUTING_ACTION'} on ${payload.data?.entity_type || payload.module}:${payload.data?.entity_id || payload.entity_id}`,
        userId: String(payload.user_id || 'system'),
      })
    } catch {}

    // Operational Fan-Out: In-App notification to the recipient desk / officer
    try {
      const recipientRole = payload.data?.assigned_role || payload.assigned_role || 'area_land_officer'
      const entityType = payload.data?.entity_type || payload.module || 'workflow'
      const entityId = payload.data?.entity_id || payload.entity_id || ''
      const actionType = payload.data?.action_type || 'Route Changed'
      const targetState = payload.data?.to_phase || payload.data?.to_state || payload.data?.state || 'next state'

      await processNotificationEvent({
        recipient_role: recipientRole,
        channel: 'IN_APP',
        title: `Workflow Action: ${actionType}`,
        message: `Entity ${entityType}:${entityId} progressed to ${targetState} (${actionType}).`,
        entity_id: entityId,
        module: entityType,
      } as any).catch(() => {})
    } catch {}

    return { handled: true, action: 'WORKFLOW_ROUTE_CHANGED_NOTIFIED' }
  },
  SECTION_COMPLETED: async (payload: any) => {
    // Powers workspace live badges & notifications
    try {
      await Audit.logCustomAction({
        activity: `Section completed: ${payload.data?.section_key} on ${payload.data?.entity_type || payload.module}:${payload.data?.entity_id || payload.entity_id} (is_complete=${payload.data?.is_complete})`,
        userId: String(payload.user_id || 'system'),
      })
    } catch {}
    return { handled: true, action: 'SECTION_COMPLETED_NOTIFIED' }
  },
  WORKFLOW_UPDATED: createAuditHandler('WORKFLOW_UPDATED'),
  DOCUMENT_REVIEWED: createAuditHandler('DOCUMENT_REVIEWED'),
  DOCUMENT_REVISION_REQUESTED: handleDocumentLifecycleSync,
  DOCUMENT_VOIDED: handleDocumentLifecycleSync,
  DOCUMENT_DELETED: handleDocumentLifecycleSync,
  DOCUMENT_GENERATED: createAuditHandler('DOCUMENT_GENERATED'),
  DOCUMENT_PDF_READY: createAuditHandler('DOCUMENT_PDF_READY'),
  STEP_GROUP_COMPLETED: createAuditHandler('STEP_GROUP_COMPLETED'),
  FILE_UPLOADED: createAuditHandler('FILE_UPLOADED'),
  FILE_ASSIGNED: createAuditHandler('FILE_ASSIGNED'),

  // Admin & Security
  MASTER_DATA_UPDATED: createAuditHandler('MASTER_DATA_AUDITED'),
  SETTINGS_CHANGED: createAuditHandler('SETTINGS_CHANGED'),
  USER_LOGIN_OTP: createAuditHandler('USER_LOGIN_OTP'),
  USER_LOGIN_OTP_EMAIL_FALLBACK: createAuditHandler('USER_LOGIN_OTP_EMAIL_FALLBACK'),
  USER_ROLE_ASSIGNED: createAuditHandler('USER_ROLE_ASSIGNED'),
  GENERIC_OTP_REQUESTED: createAuditHandler('GENERIC_OTP_REQUESTED'),
  ADMIN_ROLE_CREATED: createAuditHandler('ADMIN_ROLE_CREATED'),
  ADMIN_ROLE_UPDATED: createAuditHandler('ADMIN_ROLE_UPDATED'),
  ADMIN_USER_CREATED: createAuditHandler('ADMIN_USER_CREATED'),
  ADMIN_USER_UPDATED: createAuditHandler('ADMIN_USER_UPDATED'),

  // Checklist Events (Phase 2)
  CHECKLIST_ITEM_SUBMITTED: handleChecklistItemSubmitted,
  CHECKLIST_STAGE_SATISFIED: handleChecklistStageSatisfied,
  CHECKLIST_UPDATED: createAuditHandler('CHECKLIST_UPDATED'),
  CHECKLIST_DEADLINE_APPROACHING: createAuditHandler('CHECKLIST_DEADLINE_APPROACHING'),
}

export const processDomainEventHandler = async (
  payload: any
): Promise<Result<DomainEventHandlerResult, string>> => {
  const eventName = payload?.event_name || payload?.eventName || payload?.data?.event_name

  if (!eventName) {
    console.warn(`[processDomainEvent.job] Payload missing valid event_name, skipping:`, payload)
    return Result.fail('Payload missing valid event_name')
  }

  console.log(`[processDomainEvent.job] Processing domain event: ${eventName}`)

  // 1. Process Notifications
  try {
    await processNotificationEvent(payload)
  } catch (err) {
    console.error(`[processDomainEvent.job] Notification processing failed:`, err)
  }

  // 2. Dispatch Citizen Notification if event is citizen-facing
  try {
    const { isCitizenEvent } = await import('@/core/notifications/templates/citizen-notification.templates')
    if (isCitizenEvent(eventName)) {
      const { jobDispatcher } = await import('@/core/jobs/services/JobDispatcherService')
      await jobDispatcher.dispatch('sendCitizenNotification', payload)
    }
  } catch (err) {
    console.error(`[processDomainEvent.job] Citizen notification dispatch failed:`, err)
  }

  // 2. Dispatch to registered handler
  const handler = domainEventRegistry[eventName]
  if (!handler) {
    console.warn(`[processDomainEvent.job] No subscriber registered for: ${eventName}`)
    return Result.fail(`No subscriber registered for domain event: ${eventName}`)
  }

  try {
    const outcome = await handler(payload)
    return Result.ok(outcome)
  } catch (err: any) {
    console.error(`[processDomainEvent.job] Subscriber error for ${eventName}:`, err)
    return Result.fail(err?.message || 'Subscriber execution failure')
  }
}
