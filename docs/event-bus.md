# Event Bus & Outbox Choreography

## 1. Overview & Architecture

The CoalRR platform implements an **Atomic Transactional Outbox** pattern combined with **Event-Driven Domain Choreography**.
Statutory land acquisition workflows span multiple modules (M1–M10), paper-world gazette clearances, financial disbursements, and entitlement tracking. Cross-module side effects and downstream jobs are coordinated reliably through domain events without tight coupling.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Business Mutation                               │
│  (e.g., PublishAwardUseCase, LockPossessionUseCase, AppointNominee)    │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │  Atomic Transaction (db.$transaction)
                                   ▼
                   ┌────────────────────────────────┐
                   │    public.outbox_events        │
                   │  status = 'PENDING'            │
                   └───────────────┬────────────────┘
                                   │
                                   ▼  Trigger Dispatch
                   ┌────────────────────────────────┐
                   │    JobDispatcherService        │
                   │  job: 'pollOutbox'             │
                   └───────────────┬────────────────┘
                                   │
                ┌──────────────────┴──────────────────┐
                │                                     │
     (Dev / No-Redis)                          (Production)
                ▼                                     ▼
     Immediate in-process                 Enqueued to BullMQ Queue
     OutboxPoller.poll()                  + 60s Repeatable Safety-Net
                │                                     │
                └──────────────────┬──────────────────┘
                                   │
                                   ▼
                   ┌────────────────────────────────┐
                   │          OutboxPoller          │
                   │ SELECT FOR UPDATE SKIP LOCKED  │
                   │ status -> 'PROCESSING'         │
                   └───────────────┬────────────────┘
                                   │
                                   ▼
                   ┌────────────────────────────────┐
                   │   processDomainEventHandler    │
                   │  1. Process Notifications      │
                   │  2. Route via Event Registry   │
                   │  3. Return Result<T, E>        │
                   └───────────────┬────────────────┘
                                   │
                 ┌─────────────────┴─────────────────┐
                 │ Success                           │ Failure
                 ▼                                   ▼
        SET status = 'PROCESSED'            Increment attempts
        processed_at = now()                status = PENDING (retry)
                                            or FAILED (if >= max_attempts)
```

---

## 2. The Transactional Outbox Pattern

### 2.1 Persistence Guarantee
Every domain mutation that produces cross-module side effects writes an event record to `public.outbox_events` in the same database transaction:
```typescript
await EventBus.publish({
  event_name: 'POSSESSION_VERIFIED',
  module: 'possession',
  entity_id: record.possession_id,
  user_id: input.manager_signature_text,
  data: {
    possession_id: record.possession_id,
    proposal_id: record.proposal_id,
    schedule_ids: record.schedule_ids,
  },
}, tx)
```

### 2.2 Dual Trigger & Safety-Net Polling
1. **Immediate Trigger**: Upon writing to `outbox_events`, `EventBus.publish()` immediately dispatches `pollOutbox` via `JobDispatcherService`.
   - **Development**: Runs `OutboxPoller.poll()` immediately in-process.
   - **Production**: Enqueues to BullMQ Redis worker for asynchronous background execution.
2. **60-Second Repeatable Safety-Net**: A repeatable BullMQ job (`pollOutbox-safety-net`) runs every 60 seconds to catch any orphaned rows (e.g. if the initial dispatch call was interrupted by a network blip or process restart).
3. **Concurrency Locking**: `OutboxPoller` executes:
   ```sql
   UPDATE public.outbox_events
   SET status = 'PROCESSING', locked_by = ${lockId}::uuid
   WHERE id IN (
     SELECT id FROM public.outbox_events
     WHERE status = 'PENDING' AND attempts < max_attempts
     ORDER BY created_at ASC
     LIMIT ${batchSize}
     FOR UPDATE SKIP LOCKED
   )
   ```
   `FOR UPDATE SKIP LOCKED` guarantees safe horizontal scaling across multiple application pods without race conditions or duplicate deliveries.

---

## 3. Complete Domain Event Catalog

Every published event name across the codebase is registered in the subscriber map `domainEventRegistry` in `src/core/jobs/handlers/processDomainEvent.job.ts`:

| # | Event Name | Aliases | Publisher Location | Payload Schema / Data | Consumer / Reaction Handler |
|---|---|---|---|---|---|
| 1 | `ACQUISITION_NOTIFIED` | — | `ManualMilestoneService.recordMilestone` (SEC_9, SEC_19, DEED_EXECUTED) | `proposalId`, `trigger_event`, `gazette_ref`, `actor` | **Fork Tracks**: Captures satellite freeze snapshot, creates intake window via `claimRepository.ensureClaimIntakePublication`, spawns PAF census process instance & initial tasks, syncs checklist context. |
| 2 | `POSSESSION_VERIFIED` | — | `LockPossessionUseCase` | `possession_id`, `proposal_id`, `schedule_ids`, `status` | **Milestone Sync**: Records `POSSESSION_TAKEN` via `manualMilestoneService.recordMilestone`, syncs checklist context, unblocks disbursement and employment verification. |
| 3 | `COMPENSATION_AWARD_PUBLISHED` | `AWARD_PUBLISHED` | `PublishAwardUseCase` | `payroll_id`, `payroll_code`, `award_no`, `project_id`, `claim_window_expires_at` | **Award Reactions**: Invalidation of draft documents (`invalidateContextualDocumentsHandler`), checklist context synchronization, statutory audit trail. |
| 4 | `RNR_PAYROLL_APPROVED` | `RNR_AWARD_PUBLISHED` | `PublishRnrAwardUseCase` | `payroll_id`, `payroll_code`, `award_no`, `project_id` | **R&R Reactions**: Synchronizes checklist context for proposal, records statutory audit trail. |
| 5 | `PafCensusLockedEvent` | `CENSUS_LOCKED`, `PAF_CENSUS_LOCKED`, `PafLocked` | `LockPafCensusUseCase`, `PafFamily` | `paf_id`, `proposal_id`, `actorUserId` | **Census Lock**: Primes R&R payroll vulnerability lines (`generateVulnerabilityLinesUseCase`) for drafting active payrolls via `rnrPayrollRepository.findByProposalAndState`, invalidates draft R&R documents, syncs checklist context, unblocks R&R benefit calculations. |
| 6 | `COMPENSATION_WINDOW_EXPIRED` | `CLAIM_WINDOW_CLEARED` | `compensationWindowSweep.job.ts` | `proposal_id`, `publication_id` | **Window Clearance**: Sets `is_window_clear = true` on `claims.notification_publication`, syncs checklist context, audits event. |
| 7 | `CLAIM_PAYMENT_ELIGIBLE` | — | `TransitionClaimStateUseCase` | `claim_id`, `proposal_id`, `proj_cd`, `pan`, `pan_hash`, `pan_last4`, `owner_id` | **PAF Promotion**: Promotes eligible land claimant into PAF census family via `onClaimPaymentEligibleReaction`. |
| 8 | `CLAIM_STATE_CHANGED` | — | `onDisbursementCompleted.reaction` | `claim_id`, `previous_state`, `new_state`, `order_id`, `rtgs_urn` | If `new_state === 'PaymentEligible'`, promotes to PAF; otherwise audits claim state transition. |
| 9 | `DISBURSEMENT_ORDER_APPROVED` | — | `ApproveDisbursementOrderUseCase` | `order_id`, `payroll_id`, `net_amount`, `payee_count` | **Finance Notice**: Logs statutory approval and notifies Finance Officer for disbursement execution. |
| 10 | `DISBURSEMENT_COMPLETED` | — | `ExecuteDisbursementPaymentUseCase` | `order_id`, `lines` (`claim_id`, `share_reg_id`, `monetary_in_lieu`) | **XOR Revocation & Claim Closure**: Revokes nominee pool contributions if monetary compensation was chosen, transitions claims to 'Paid', publishes `CLAIM_STATE_CHANGED`. |
| 11 | `DISBURSEMENT_TRIBUNAL_TRANSFORMED` | — | `TransformToTribunalUseCase` | `disbursement_id`, `tribunal_case_no`, `court_name` | **Tribunal Audit**: Logs statutory court transfer and notifies legal cell. |
| 12 | `POOL_THRESHOLD_MET` | — | `poolThresholdCheck.job.ts` | `pool_id`, `pooled_acres` | **Nominee Threshold**: Audits statutory 2.0-acre threshold achievement and notifies Nominee Pool coordinator. |
| 13 | `EMPLOYMENT_APPOINTED` | `employmentAppointed` | `AppointNomineeUseCase` | `application_id`, `job_serial_code`, `actor`, `post_title`, `unit_cd`, `joining_date` | **Appointment Finalization**: Invalidates draft employment documents, records permanent statutory serial, syncs entitlement ledger. |
| 14 | `PROPOSAL_CREATED` | — | `CreateProposalUseCase`, `Proposal` | `proposal_id`, `proj_cd`, `acq_mode_id` | Typed audit logger & notification to Area Land Officer. |
| 15 | `PROPOSAL_SUBMITTED` | — | `SubmitProposalUseCase`, `Proposal` | `proposal_id`, `current_stage_cd` | Syncs checklist context and audits submission. |
| 16 | `PROPOSAL_STATE_TRANSITIONED` | — | `UpdateProposalUseCase`, `Proposal` | `proposal_id`, `from_state`, `to_state`, `transition` | If returned/rejected: invalidates contextual documents; syncs checklist context. |
| 17 | `PROPOSAL_RETURNED` | — | `Proposal`, `UpdateProposalUseCase` | `proposal_id`, `comments`, `returned_by` | **Document Invalidation**: Voids contextual draft documents (`invalidateContextualDocumentsHandler`) and syncs checklist context. |
| 18 | `PROPOSAL_APPROVED` | — | `Proposal`, `UpdateProposalUseCase` | `proposal_id` | Syncs checklist context and audits approval. |
| 19 | `PROPOSAL_REJECTED` | — | `Proposal`, `UpdateProposalUseCase` | `proposal_id`, `rejection_reason` | Voids draft documents and syncs checklist context. |
| 20 | `PROPOSAL_CANCELLED` | — | `Proposal`, `UpdateProposalUseCase` | `proposal_id`, `cancel_reason` | Voids draft documents and syncs checklist context. |
| 21 | `PROPOSAL_BOARD_APPROVED` | — | `ApproveBoardDeviationUseCase`, `Proposal` | `proposal_id`, `board_resolution_ref` | Voids draft documents and syncs checklist context. |
| 22 | `PROJECT_LIMIT_REVISED` | `PROPOSAL_LIMIT_BREACHED` | `ApproveBoardDeviationUseCase`, `Proposal` | `proposal_id`, `limit_type`, `excess_amount` | Voids draft documents and syncs checklist context. |
| 23 | `PROJECT_CREATED` | — | `CreateProjectUseCase`, `Project` | `project_id`, `proj_cd`, `name` | Typed audit logger & notification to Project Cell. |
| 24 | `PROJECT_UPDATED` | — | `UpdateProjectUseCase`, `Project` | `project_id`, `changes` | Typed audit logger. |
| 25 | `PROJECT_DELETED` | — | `DeleteProjectUseCase` | `project_id` | Typed audit logger. |
| 26 | `PROJECT_BASELINE_LOCKED` | `PROJECT_LOCKED` | `BaselineLockUseCase`, `Project` | `project_id`, `locked_by` | Typed audit logger & unlocks proposal preparation. |
| 27 | `MOUZA_ADDED_TO_PROJECT` | — | `AddMouzaToProjectUseCase` | `project_id`, `mouza_lgd` | Invalidation of contextual drafts, checklist synchronization, audit trail. |
| 28 | `FORM_XXII_APPROVED` | — | `ApproveFormXXIIUseCase` | `project_id`, `approval_no` | Typed audit logger. |
| 29 | `WORKFLOW_UPDATED` | — | `sign/route.ts`, `transition/route.ts`, `TaskWorkflowEngine` | `entity_id`, `module`, `action`, `transition` | Syncs checklist context for proposal entities, audits step transition. |
| 30 | `DOCUMENT_REVIEWED` | — | `review/route.ts` | `instance_id`, `decision`, `reviewer_id` | Typed audit logger. |
| 31 | `DOCUMENT_REVISION_REQUESTED` | — | `review/route.ts` | `instance_id`, `comments` | Invalidation of draft document instance, notification to creator. |
| 32 | `DOCUMENT_GENERATED` | — | `generateDocument.job.ts` | `instance_id`, `template_code` | Typed audit logger. |
| 33 | `STEP_GROUP_COMPLETED` | — | `StepTrackingService` | `entity_id`, `step_group_code` | Typed audit logger & phase progression check. |
| 34 | `MASTER_DATA_UPDATED` | — | `master-data/[table]/actions.ts` | `table`, `operation`, `row_id` | Master data audit logger & cache invalidation. |
| 35 | `SETTINGS_CHANGED` | — | `UpdateSystemConfigUseCase` | `category`, `keys_updated` | Security audit logger. |
| 36 | `USER_LOGIN_OTP` | `GENERIC_OTP_REQUESTED` | `src/lib/otp.ts` | `user_id`, `mobile`, `otp_hash` | Dispatches SMS/Email notification via `processNotificationEvent`. |
| 37 | `FILE_UPLOADED` | `FILE_ASSIGNED` | `UploadFileUseCase`, `LinkFileUseCase` | `file_id`, `entity_type`, `entity_id` | Audit trail for uploaded file evidence. |
| 38 | `ADMIN_ROLE_CREATED` | `ADMIN_ROLE_UPDATED` | `AdminRole` | `role_id`, `name` | Security audit logging. |
| 39 | `ADMIN_USER_CREATED` | `ADMIN_USER_UPDATED` | `AdminUser` | `user_id`, `email` | Security audit logging. |
| 40 | `PafRegistered` / `Submitted` / `Verified` / `Locked` | — | `PafFamily` | `paf_id`, `actorUserId` | Census lifecycle auditing. |
|| 41 | `SECTION_COMPLETED` | — | `UpdateProposalRatesUseCase`, `UpdateProposalCostSheetUseCase`, `DeletePlotUseCase`, `AddPlotsToProposalUseCase` | `entity_id`, `module`, `action`, `transition` | Powers workspace live badges & notifications, audit trail. |
|| 42 | `DOCUMENT_PDF_READY` | — | `GenerateDocumentUseCase` | `instance_id`, `template_code` | Document generation completion notification. |
|| 43 | `DOCUMENT_VOIDED` | — | `PrismaDocumentInstanceRepository` | `instance_id`, `template_code`, `application_id` | Document voided lifecycle sync to checklist & audit. |
|| 44 | `DOCUMENT_DELETED` | — | `PrismaDocumentInstanceRepository` | `instance_id`, `template_code`, `application_id` | Document deleted lifecycle sync to checklist & audit. |
|| 45 | `MILESTONE_PROGRESSION_COMPLETED` | — | `ProposalMilestoneProgressionService` | `entity_id`, `entity_type`, `milestone_type` | Audit logging for milestone progression. |
|| 46 | `CHECKLIST_ITEM_SUBMITTED` | — | `UpdateChecklistSubmissionUseCase` | `checklist_id`, `item_id`, `submission_data` | Checklist item submission reaction handler. |
|| 47 | `CHECKLIST_STAGE_SATISFIED` | — | `UpdateChecklistSubmissionUseCase` | `checklist_id`, `stage_id` | Checklist stage satisfaction reaction handler. |
|| 48 | `CHECKLIST_DEADLINE_APPROACHING` | — | `checklistDeadlineSweep.job.ts` | `checklist_id`, `deadline_date`, `recipient_role` | Checklist deadline approaching notification. |
|| 49 | `CHECKLIST_UPDATED` | — | `UpdateChecklistSubmissionUseCase`, `WorkflowReturnInvalidationService`, `processDomainEvent.job` | `instanceId`, `templateCode`, `applicationId`, `action` | Checklist context sync on document lifecycle changes. |



---

## 4. Error Handling & The Result Pattern

`processDomainEventHandler` strictly conforms to the Clean Architecture Result pattern (`Result<DomainEventHandlerResult, string>`):
```typescript
const result = await processDomainEventHandler(payload)

if (result.isSuccess) {
  // Handled cleanly
  console.log(`Handled event: ${result.value.eventName}, action: ${result.value.action}`)
} else {
  // Handler failure: OutboxPoller catches error and increments attempt counter
  console.error(`Failed to handle event: ${result.error}`)
}
```

When an event encounters an unrecoverable error:
- OutboxPoller increments `attempts = attempts + 1`.
- If `attempts >= max_attempts` (default: 5), status transitions to `FAILED` with `error_msg` recorded.
- If `attempts < max_attempts`, status resets to `PENDING` for backoff retry.
- When execution succeeds, status transitions to `PROCESSED` with `processed_at = now()`.

---

## 5. Testing & Verification

Comprehensive unit tests are located in:
- `tests/unit/core/jobs/processDomainEvent.test.ts`:
  1. Registry completeness (verifying all 40+ published events route to registered handlers).
  2. Validation and error handling (missing `event_name` and unregistered events return `Result.fail()`).
  3. Specific reaction logic (satellite freeze, milestone sync, XOR revocation, document voiding, typed no-op audits).
  4. OutboxPoller end-to-end processing and `PROCESSED` status transition.
- `tests/unit/core/workflow/AcquisitionNotifiedEvent.test.ts`:
  1. ACQUISITION_NOTIFIED fork tracks (freeze snapshot, claim publication, PAF census instance).
