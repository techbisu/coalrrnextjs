import { db } from '@/lib/db'

async function main() {
  console.log('\n=== milestone_definition (LAND_SCHEDULE) ===')
  const ms = await (db as any).milestone_definition.findMany({
    where: { module_code: 'LAND_SCHEDULE', is_active: true },
    orderBy: [{ milestone_code: 'asc' }],
    select: { milestone_code: true, description: true, module_code: true, is_active: true, metadata_schema: true }
  })
  console.table(ms)

  console.log('\n=== process_step_group (LAND_SCHEDULE) ===')
  const gs = await (db as any).process_step_group.findMany({
    where: { process_code: 'LAND_SCHEDULE' },
    orderBy: [{ display_order: 'asc' }],
    include: { process_step_definition: { orderBy: { step_order: 'asc' } } }
  })
  if (!gs.length) { console.log('EMPTY — seed not yet run') }
  gs.forEach((g: any) => {
    console.log('\nGROUP:', g.group_code, '|', g.group_label)
    g.process_step_definition.forEach((d: any) =>
      console.log(' ', d.step_order, d.step_key, '|', d.task_type ?? 'NO_TYPE', '|', d.required_role)
    )
  })

  await db.$disconnect()
}
main().catch(console.error)
