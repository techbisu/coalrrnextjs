import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const cols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'document_template_signature';
    `)
    console.log('Columns:')
    console.table(cols)

    const rows = await db.$queryRawUnsafe<any[]>(`
      SELECT * FROM public.document_template_signature;
    `)
    console.log('Rows count:', rows.length)
    console.table(rows)
  } finally {
    await db.$disconnect()
  }
}
inspect()
