/** Read-only probe: FSM transitions + group chain per machine. */
import { Client } from 'pg'

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  for (const machine of ['LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR']) {
    const t = await c.query(
      `SELECT from_state, to_state, transition_name, required_permission, routing_type
         FROM public.workflow_transitions
        WHERE workflow_code = $1 AND is_active = true
        ORDER BY from_state, to_state`,
      [machine],
    )
    console.log(`\n══ ${machine} transitions (${t.rows.length}) ══`)
    for (const r of t.rows) {
      console.log(`  ${r.from_state} → ${r.to_state}  [${r.transition_name}] perm=${r.required_permission ?? 'NONE'} route=${r.routing_type ?? '-'}`)
    }
  }
  const g = await c.query(
    `SELECT group_code, required_for_transition, workflow_state_code
       FROM public.process_step_group
      WHERE process_code = 'LAND_SCHEDULE' AND is_active = true AND required_for_transition IS NOT NULL
      ORDER BY display_order`,
  )
  console.log('\n══ group chain (required_for_transition) ══')
  for (const r of g.rows) console.log(`  ${r.group_code} → next=${r.required_for_transition} (state=${r.workflow_state_code ?? '-'})`)
  await c.end()
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
