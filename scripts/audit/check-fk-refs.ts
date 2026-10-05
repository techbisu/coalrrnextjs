import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const fks = await db.$queryRawUnsafe<any[]>(`
      SELECT
        tc.table_schema, 
        tc.table_name, 
        kcu.column_name, 
        ccu.table_schema AS foreign_table_schema,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name 
      FROM information_schema.table_constraints AS tc 
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' 
        AND ccu.table_name IN ('milestone_definition', 'process_step_group', 'checklist');
    `)
    console.table(fks)

    // Also check if any table references these 5 milestone IDs
    const synIds = [
      'fc6010b8-5915-4b36-b3eb-f5f44bc22fc4',
      '7e133a58-d7ed-4d8a-8b03-68bdcc59fd1d',
      '94c68e38-3aa9-495c-9f65-c7dc6d8fe643',
      '4559eacd-f365-4fea-aa9b-6ce35efc451b',
      '3a21b0da-1ca3-4e0d-ac66-df2ab34c6191'
    ]
    const mm = await db.$queryRawUnsafe<any[]>(`
      SELECT COUNT(*) as count FROM public.manual_milestone WHERE milestone_id = ANY($1::uuid[])
    `, synIds).catch(() => [{ count: 'table or col not found' }])
    console.log('manual_milestone references:', mm)

  } catch (e: any) {
    console.error('Error:', e)
  } finally {
    await db.$disconnect()
  }
}

check()
