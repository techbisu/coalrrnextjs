/** Read-only probe: which roles hold the key proposal.* permissions. */
import { Client } from 'pg'

const PERMS = ['proposal.submit', 'proposal.approve', 'proposal.return', 'proposal.escalate', 'proposal.reject', 'proposal.reassign', 'edx.record']

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  for (const perm of PERMS) {
    const r = await c.query(
      `SELECT ro.name AS role
         FROM public.role ro
         JOIN public.role_has_permission rhp ON rhp.role_id = ro.role_id
         JOIN public.permission p ON p.permission_id = rhp.permission_id
        WHERE p.name = $1 ORDER BY 1`,
      [perm],
    )
    console.log(perm.padEnd(22), '→', r.rows.map(x => x.role).join(', ') || 'NOBODY')
  }
  await c.end()
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
