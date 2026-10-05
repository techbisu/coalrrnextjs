/** Read-only probe: effective permissions of key roster users (AuthorizationService semantics). */
import { Client } from 'pg'

const USERS = ['gm.lre@coalrr.gov.in', 'area@coalrr.gov.in', 'areagm@coalrr.gov.in', 'landclerk@coalrr.gov.in', 'superadmin@coalrr.in']

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  for (const email of USERS) {
    const u = await c.query(`SELECT user_id FROM public."user" WHERE email = $1`, [email])
    if (!u.rows[0]) { console.log(email, 'NOT FOUND'); continue }
    const id = String(u.rows[0].user_id)
    const r = await c.query(
      `SELECT p.name
         FROM public.model_has_role mhr
         JOIN public.role ro ON ro.role_id = mhr.role_id
         JOIN public.role_has_permission rhp ON rhp.role_id = ro.role_id
         JOIN public.permission p ON p.permission_id = rhp.permission_id
        WHERE mhr.model_type = 'user' AND mhr.model_id = $1
        ORDER BY 1`,
      [id],
    )
    const perms = r.rows.map(x => x.name)
    console.log(`\n${email} (id=${id}) roles+perms (${perms.length}):`)
    console.log('  proposal.*:', perms.filter(p => p.startsWith('proposal.')).join(', ') || 'NONE')
    console.log('  tier.*:', perms.filter(p => p.startsWith('tier.')).join(', ') || 'NONE')
  }
  await c.end()
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
