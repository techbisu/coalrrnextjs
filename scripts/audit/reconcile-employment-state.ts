/**
 * scripts/audit/reconcile-employment-state.ts
 *
 * CLI wrapper for the employmentReconciliation job handler.
 *
 * Defaults to **read-only dry-run** mode. Use `--fix` to opt-in to mutations.
 * Operators can audit live production state safely without ad-hoc SQL.
 *
 * Usage:
 *   npx tsx scripts/audit/reconcile-employment-state.ts          # dry-run (read-only)
 *   npx tsx scripts/audit/reconcile-employment-state.ts --fix     # apply safe repairs
 */

import { employmentReconciliationJob } from '@/core/jobs/handlers/employmentReconciliation.job'

async function main() {
  const args = process.argv.slice(2)
  const fix = args.includes('--fix') || args.includes('--apply')
  const dryRun = !fix

  console.log(`\n[reconcile-employment-state] Mode: ${dryRun ? 'DRY-RUN (read-only)' : 'FIX (mutations enabled)'}\n`)

  const result = await employmentReconciliationJob({ dryRun })

  if (result.isFailure) {
    console.error(`[reconcile-employment-state] FAILED: ${result.error}`)
    process.exit(1)
  }

  const report = result.value

  console.log(`\n[reconcile-employment-state] Reconciliation Report:`)
  console.log(`  Pools THRESHOLD_MET with active app: ${report.poolsThresholdMetWithActiveApp.length}`)
  for (const d of report.poolsThresholdMetWithActiveApp) {
    console.log(`    - pool ${d.poolId} (${d.poolStatus}) → app ${d.applicationId} (${d.applicationState})`)
  }

  console.log(`  Pools APPLICATION_SUBMITTED missing Form-A (BR-56): ${report.poolsApplicationSubmittedMissingFormA.length}`)
  for (const p of report.poolsApplicationSubmittedMissingFormA) {
    console.log(`    - pool ${p.poolId}: ${p.signedFormACount}/${p.activeContributions} active contributions signed`)
  }

  console.log(`  APPOINTED apps missing CONSUMED pool / JOB_CONSUMED ledger: ${report.appointedAppsMissingConsumedPool.length}`)
  for (const a of report.appointedAppsMissingConsumedPool) {
    console.log(`    - app ${a.applicationId}: pool=${a.poolStatus}, JOB_CONSUMED=${a.hasJobConsumed}`)
  }

  console.log(`  Process state mismatches: ${report.processStateMismatch.length}`)
  for (const m of report.processStateMismatch) {
    console.log(`    - process ${m.processId} (entity ${m.entityId}): process=${m.processState} !== app=${m.applicationState}`)
  }

  console.log(`  Stuck/failed outbox events: ${report.stuckOutboxEvents.length}`)
  for (const e of report.stuckOutboxEvents) {
    console.log(`    - ${e.id} (${e.eventName}): status=${e.status}, attempts=${e.attempts}${e.errorMsg ? `, error="${e.errorMsg}"` : ''}`)
  }

  console.log(`  Repairs applied: ${report.repairsApplied.length}`)
  for (const r of report.repairsApplied) {
    console.log(`    - ${r}`)
  }

  if (dryRun && report.repairsApplied.length > 0) {
    console.log(`\n[reconcile-employment-state] Dry-run complete. ${report.repairsApplied.length} repairs identified. Re-run with --fix to apply.`)
  } else if (!dryRun) {
    console.log(`\n[reconcile-employment-state] Fix mode complete. ${report.repairsApplied.length} repairs applied.`)
  }

  process.exit(0)
}

main().catch((err) => {
  console.error('[reconcile-employment-state] Unhandled error:', err)
  process.exit(1)
})
