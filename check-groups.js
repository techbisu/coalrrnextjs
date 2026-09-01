const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
(async () => {
  console.log('\n=== Step definitions per phase ===');
  const steps = await db.process_step_definition.findMany({
    where: { process_step_group: { process_code: 'LAND_SCHEDULE', is_active: true } },
    select: { step_label: true, task_type: true, required_role: true, step_order: true, metadata_json: true, is_mandatory: true,
      process_step_group: { select: { group_code: true } }
    },
    orderBy: { step_order: 'asc' }
  });
  
  let currentGroup = '';
  for (const s of steps) {
    const gc = s.process_step_group?.group_code || 'UNKNOWN';
    if (gc !== currentGroup) {
      currentGroup = gc;
      console.log(`\n--- ${currentGroup} ---`);
    }
    const meta = s.metadata_json || {};
    const formType = meta.template_code || meta.document_type || meta.action_code || meta.checklist_code || '';
    console.log(`  ${String(s.step_order).padStart(2)}. [${s.task_type}] ${s.step_label} → role: ${s.required_role || 'any'} | mandatory: ${s.is_mandatory} | ${formType}`);
  }
  await db.$disconnect();
})();
