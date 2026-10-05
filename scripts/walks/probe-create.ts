/**
 * Quick probe: full login → create proposal → check workflow_code persistence.
 * Read-only except the created probe proposal (cleaned up).
 */
import { Client } from 'pg'
import fs from 'fs'

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'

async function main() {
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ portal: 'ecl', email: 'superadmin@coalrr.in', password: 'demo1234' }),
  })
  const login = await loginRes.json()
  if (!login?.requireOtp) throw new Error(`login: ${loginRes.status} ${JSON.stringify(login)}`)
  const verifyRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: login.sessionId, otp: login.devOtp }),
  })
  const cookie = (verifyRes.headers.getSetCookie?.() ?? []).find(c => c.startsWith('coalrr_session='))?.split(';')[0]
  if (!verifyRes.ok || !cookie) throw new Error(`verify: ${verifyRes.status}`)

  const createRes = await fetch(`${BASE_URL}/api/schedules`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ project_id: '204999M9990001', acq_mode_id: 1, proposal_title: `M2WALK-PROBE-${Date.now()}`, area_office: '4101', mine_cd: '4103' }),
  })
  const created = await createRes.json()
  console.log('create HTTP:', createRes.status, created.id ?? JSON.stringify(created).slice(0, 200))
  if (!created.id) process.exit(1)

  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  const r = await c.query('SELECT workflow_code, overall_status, current_stage_cd FROM acquisition.acq_proposal WHERE proposal_id = $1', [created.id])
  console.log('after create:', JSON.stringify(r.rows[0]))
  const tasks = await c.query(`SELECT count(*)::int AS n FROM public.workflow_task t JOIN public.process_instance i ON i.id = t.process_instance_id WHERE i.entity_id = $1`, [created.id])
  console.log('pending tasks spawned:', tasks.rows[0].n)

  // Cleanup the probe proposal.
  const id = created.id
  await c.query(`DELETE FROM public.workflow_task WHERE process_instance_id IN (SELECT id FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1)`, [id])
  await c.query(`DELETE FROM public.timeline_event WHERE process_instance_id IN (SELECT id FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1)`, [id])
  await c.query(`DELETE FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1`, [id])
  await c.query(`DELETE FROM edx.exchange WHERE entity_type='acq_land_schedule' AND entity_id=$1`, [id])
  await c.query(`DELETE FROM public.checklist_submission WHERE checkable_type='acq_land_schedule' AND checkable_id=$1`, [id])
  await c.query(`DELETE FROM acquisition.acq_proposal WHERE proposal_id=$1`, [id])
  console.log('probe proposal cleaned')
  await c.end()
}

main().catch(e => { console.error('PROBE FAIL:', e.message); process.exit(1) })
