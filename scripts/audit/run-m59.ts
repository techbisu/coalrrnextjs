import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from 'pg'
import { resolveDatabaseUrl } from '../../src/core/config/database.config'

async function runMigration() {
  const client = new Client({ connectionString: resolveDatabaseUrl() })
  client.on('notice', (msg) => {
    console.log(`[PG NOTICE] ${msg.message}`)
  })

  await client.connect()
  console.log('Connected to PostgreSQL database.')

  try {
    const migrationPath = join(process.cwd(), 'db', 'migrations', 'M59_db_purge_and_reconcile_phase2.sql')
    console.log(`Reading migration file: ${migrationPath}`)
    const sql = readFileSync(migrationPath, 'utf8')

    console.log('Executing M59 migration within transaction...')
    const startTime = Date.now()
    await client.query(sql)
    const duration = Date.now() - startTime

    console.log(`✅ Migration M59 executed successfully in ${duration}ms!`)
  } catch (error: any) {
    console.error('❌ Migration M59 execution failed:', error.message)
    if (error.detail) console.error('Detail:', error.detail)
    if (error.hint) console.error('Hint:', error.hint)
    if (error.where) console.error('Where:', error.where)
    process.exit(1)
  } finally {
    await client.end()
    console.log('Disconnected from database.')
  }
}

runMigration()
