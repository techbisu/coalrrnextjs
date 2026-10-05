/** Read-only probe: LAND_SCHEDULE desk roles vs tier.* grants. */
import { Client } from 'pg'

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  const roles = await c.query(
    `SELECT DISTINCT psd.required_role
       FROM public.process_step_definition psd
       JOIN public.process_step_group psg ON psg.id = psd.group_id
      WHERE psd.required_role IS NOT NULL AND psg.is_active = true AND psg.process_code = 'LAND_SCHEDULE'
      ORDER BY 1`,
  )
  const names: string[] = roles.rows.map(r => r.required_role)
  console.log('desk roles:', JSON.stringify(names))
  const tiers = await c.query(
    `SELECT r.name AS role, p.name AS perm
       FROM public.role r
       JOIN public.role_has_permission rhp ON rhp.role_id = r.role_id
       JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE p.name LIKE 'tier.%' ORDER BY r.name`,
  )
  const byRole: Record<string, string[]> = {}
  for (const t of tiers.rows) (byRole[t.role] ??= []).push(t.perm)
  for (const n of names) console.log(n.padEnd(28), '→', JSON.stringify(byRole[n] ?? 'NO TIER PERMS'))
  const groups = await c.query(
    `SELECT psg.group_code, psd.required_role
       FROM public.process_step_definition psd
       JOIN public.process_step_group psg ON psg.id = psd.group_id
      WHERE psd.required_role = 'Unit Surveyor' AND psg.is_active = true
      ORDER BY 1`,
  )
  console.log('Unit Surveyor groups:', JSON.stringify(groups.rows))
  // Groups with NO step definitions (BR-21 blockers) + candidate HQ roles' tiers.
  const empty = await c.query(
    `SELECT psg.group_code
       FROM public.process_step_group psg
      WHERE psg.process_code = 'LAND_SCHEDULE' AND psg.is_active = true
        AND NOT EXISTS (SELECT 1 FROM public.process_step_definition psd WHERE psd.group_id = psg.id)
      ORDER BY 1`,
  )
  console.log('groups WITHOUT step definitions:', JSON.stringify(empty.rows.map(r => r.group_code)))
  const cand = await c.query(
    `SELECT r.name AS role, p.name AS perm
       FROM public.role r
       LEFT JOIN public.role_has_permission rhp ON rhp.role_id = r.role_id
       LEFT JOIN public.permission p ON p.permission_id = rhp.permission_id AND p.name LIKE 'tier.%'
      WHERE r.name IN ('Land Officer LRE', 'GM LRE') ORDER BY 1, 2`,
  )
  console.log('candidate HQ roles:', JSON.stringify(cand.rows))
  await c.end()
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
