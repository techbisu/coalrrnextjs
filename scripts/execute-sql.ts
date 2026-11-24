import 'dotenv/config'
import fs from 'fs'
import path from 'path'
import { createRawPrismaClient } from '../src/lib/prisma-client'

const db = createRawPrismaClient()

async function main() {
  const filePath = process.argv[2]
  if (!filePath) {
    console.error('Usage: npx tsx scripts/execute-sql.ts <path-to-sql>')
    process.exit(1)
  }

  const absolutePath = path.resolve(process.cwd(), filePath)
  if (!fs.existsSync(absolutePath)) {
    console.error(`File not found: ${absolutePath}`)
    process.exit(1)
  }

  const sql = fs.readFileSync(absolutePath, 'utf-8')
  console.log(`Executing SQL from ${absolutePath}...`)
  
  await db.$executeRawUnsafe(sql)
  console.log('SQL executed successfully!')
}

main()
  .catch((e) => {
    console.error('Error executing SQL:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
