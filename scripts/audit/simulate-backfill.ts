import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const rows = await db.$queryRawUnsafe<any[]>(`
      SELECT 
        workflow_code,
        transition_name,
        from_state,
        to_state,
        CASE
          WHEN workflow_code = 'COMPENSATION_PAYROLL' THEN
            CASE
              WHEN to_state = 'Rejected' OR transition_name LIKE '%reject%' THEN 'payroll.reject'
              WHEN transition_name LIKE '%return%' OR transition_name LIKE '%reopen%' THEN 'payroll.return'
              ELSE 'payroll.forward'
            END
          ELSE
            CASE
              WHEN to_state = 'Rejected' OR transition_name LIKE '%reject%' THEN 'proposal.reject'
              WHEN transition_name LIKE '%return%' OR transition_name LIKE '%reopen%' OR transition_name LIKE '%recall%' THEN 'proposal.return'
              WHEN transition_name LIKE '%escalate%' THEN 'proposal.escalate'
              WHEN transition_name LIKE '%submit_for_unit%' THEN 'proposal.submit'
              ELSE 'proposal.approve'
            END
        END as calculated_permission
      FROM public.workflow_transitions
      ORDER BY workflow_code, transition_name;
    `)
    const summary: Record<string, number> = {}
    for (const r of rows) {
      summary[r.calculated_permission] = (summary[r.calculated_permission] || 0) + 1
    }
    console.log('Permission distribution:', summary)
    console.table(rows.slice(0, 20))
  } finally {
    await db.$disconnect()
  }
}
check()
