import 'dotenv/config'
import { Client } from 'pg'
import { resolveDatabaseUrl } from '../../src/core/config/database.config'

async function check() {
  const client = new Client({ connectionString: resolveDatabaseUrl() })
  await client.connect()
  const res = await client.query(`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool_contribution';
  `)
  console.table(res.rows)
  await client.end()
}

check()
