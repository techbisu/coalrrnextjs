/** Read-only probe: ALL LAND_SCHEDULE groups anchored to apex/gazette states. */
import { Client } from 'pg'

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  const g = await c.query(
    `SELECT group_code, workflow_state_code, required_for_transition, display_order, is_active
       FROM public.process_step_group
      WHERE process_code = 'LAND_SCHEDULE'
        AND workflow_state_code IN ('DirectorConsentPending','CmdSanctionPending','BoardEscalation','GazetteS4Pending','GazetteS7Pending','GazetteS9Pending','GazetteS11Pending','StateLaApplicationPending','CostDepositPending','Sec19Pending','AdministrativeApproval')
      ORDER BY workflow_state_code, display_order`,
  )
  for (const r of g.rows) {
    console.log(`${r.is_active ? 'ACTIVE ' : 'inactive'} ${r.group_code.padEnd(24)} state=${(r.workflow_state_code ?? '-').padEnd(26)} next=${r.required_for_transition ?? '-'} (order=${r.display_order})`)
  }
  await c.end()
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
