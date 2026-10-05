import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function main() {
  const db = createRawPrismaClient()
  try {
    // 1. Check schemas of all tables mentioned
    const tables = await db.$queryRawUnsafe<any[]>(`
      SELECT table_schema, table_name 
      FROM information_schema.tables 
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name;
    `)
    console.log('All DB tables count:', tables.length)
    
    // Look for legacy or old
    const legacyTables = tables.filter(t => 
      t.table_name.includes('legacy') || t.table_name.includes('old') ||
      t.table_name.startsWith('_')
    )
    console.log('Legacy/Old tables:', legacyTables)

    // Check master.acqu_mode columns and rows
    const acquModeCols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'master' AND table_name = 'acqu_mode';
    `)
    console.log('master.acqu_mode columns:', acquModeCols)

    const acquModes = await db.$queryRawUnsafe<any[]>(`
      SELECT * FROM master.acqu_mode;
    `)
    console.log('master.acqu_mode rows:', acquModes)

    const chkCols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type FROM information_schema.columns 
      WHERE table_schema = 'master' AND table_name = 'checklist';
    `)
    console.log('master.checklist columns:', chkCols)
    const mfr = await db.$queryRawUnsafe<any[]>(`SELECT * FROM acquisition.mode_fork_reaction;`)
    console.log('acquisition.mode_fork_reaction:')
    console.table(mfr)
    const awd = await db.$queryRawUnsafe<any[]>(`SELECT * FROM payroll.award_sequence;`)
    console.log('payroll.award_sequence:')
    console.table(awd)

  } catch (e) {
    console.error('Error:', e)
  } finally {
    await db.$disconnect()
  }
}

main()
