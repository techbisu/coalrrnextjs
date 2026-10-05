import 'dotenv/config'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

const ROOT = process.cwd()
const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  '.kilo',
  'out',
  'generated',
  'scratch',
  'examples',
  '.agents',
])

function collectFiles(dir: string): { path: string; content: string }[] {
  const result: { path: string; content: string }[] = []
  function walk(currentDir: string) {
    let entries: string[] = []
    try { entries = readdirSync(currentDir) } catch { return }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) continue
      const fullPath = join(currentDir, entry)
      let st
      try { st = statSync(fullPath) } catch { continue }
      if (st.isDirectory()) {
        walk(fullPath)
      } else if (/\.(ts|tsx|js|mjs|sql|json|md)$/.test(entry)) {
        try {
          result.push({
            path: relative(ROOT, fullPath).replace(/\\/g, '/'),
            content: readFileSync(fullPath, 'utf8'),
          })
        } catch {}
      }
    }
  }
  walk(dir)
  return result
}

async function main() {
  const db = createRawPrismaClient()

  console.log('=== 4. E3: MILESTONE REFERENCE CENSUS ===')
  const milestoneCandidates = [
    // Sec 4
    'CBA_SECTION_4_NOTIFICATION',
    'SEC_4_NOTIFIED',
    'SECTION_4_NOTIFICATION',
    // Sec 7
    'CBA_SECTION_7_NOTIFICATION',
    'SEC_7_NOTIFIED',
    'SECTION_7_NOTIFICATION',
    // Sec 9
    'CBA_SECTION_9_NOTIFICATION',
    'SEC_9_NOTIFIED',
    'SECTION_9_NOTIFICATION',
    // Sec 11
    'CBA_SECTION_11_DECLARATION',
    'SEC_11_NOTIFIED',
    'SECTION_11_NOTIFICATION',
    // Mutation
    'MUTATION_COMPLETE',
    'MUTATION_COMPLETED',
  ]

  // 1. Check in DB: public.milestone_definition
  const dbMilestones = await db.$queryRawUnsafe<any[]>(`
    SELECT *
    FROM public.milestone_definition
    WHERE milestone_code IN (${milestoneCandidates.map(c => `'${c}'`).join(', ')})
    ORDER BY milestone_code;
  `)
  console.log('Milestone definitions currently in DB (count):', dbMilestones.length)
  if (dbMilestones.length > 0) {
    console.log('Sample columns:', Object.keys(dbMilestones[0]))
    console.table(dbMilestones.map(m => ({
      milestone_code: m.milestone_code,
      milestone_name: m.milestone_name || m.name || m.label || m.description,
      workflow_code: m.workflow_code
    })))
  }

  // Also query all milestone codes in public.milestone_definition
  const allDbMilestones = await db.$queryRawUnsafe<any[]>(`
    SELECT milestone_code, module_code FROM public.milestone_definition ORDER BY milestone_code;
  `)
  console.log('Total milestone_definitions in DB:', allDbMilestones.length)

  // 2. Codebase Reference Census across files
  console.log('Scanning codebase files...')
  const dirsToScan = ['src', 'tests', 'prisma', 'db', 'scripts', 'docs']
  const allFiles: { path: string; content: string }[] = []
  for (const d of dirsToScan) {
    allFiles.push(...collectFiles(join(ROOT, d)))
  }

  const censusCounts: Record<string, { total: number; breakdown: Record<string, number>; files: string[] }> = {}
  for (const c of milestoneCandidates) {
    censusCounts[c] = { total: 0, breakdown: { src: 0, tests: 0, prisma: 0, db: 0, scripts: 0, docs: 0 }, files: [] }
  }

  for (const file of allFiles) {
    const topDir = file.path.split('/')[0]
    for (const c of milestoneCandidates) {
      // match as exact whole token / word boundary
      const re = new RegExp(`\\b${c}\\b`, 'g')
      const matches = file.content.match(re)
      if (matches && matches.length > 0) {
        censusCounts[c].total += matches.length
        if (censusCounts[c].breakdown[topDir] !== undefined) {
          censusCounts[c].breakdown[topDir] += matches.length
        }
        censusCounts[c].files.push(`${file.path} (${matches.length})`)
      }
    }
  }

  console.log('\n--- MILESTONE OCCURRENCE TABULATION ---')
  console.table(
    milestoneCandidates.map(c => ({
      milestone_code: c,
      total_occurrences: censusCounts[c].total,
      src: censusCounts[c].breakdown.src,
      tests: censusCounts[c].breakdown.tests,
      prisma_seeds: censusCounts[c].breakdown.prisma,
      db_migrations: censusCounts[c].breakdown.db,
      docs: censusCounts[c].breakdown.docs,
      in_db_milestone_definition: dbMilestones.some(m => m.milestone_code === c) ? 'YES' : 'NO'
    }))
  )

  console.log('\nDetailed file locations for milestone candidates:')
  for (const c of milestoneCandidates) {
    console.log(`\nCandidate [${c}]: ${censusCounts[c].total} occurrences across ${censusCounts[c].files.length} files:`)
    for (const f of censusCounts[c].files) {
      console.log(`  - ${f}`)
    }
  }

  console.log('\n=== 5. TWO-KEY PROOF ON LEGACY CANDIDATES ===')
  // Check master.checklist
  const masterChecklistMatches: string[] = []
  for (const file of allFiles) {
    if (file.content.includes('master.checklist') || file.content.includes('"master"."checklist"') || file.content.match(/\bchecklist\b/i)) {
      if (file.content.includes('master.checklist') || file.content.includes('master"."checklist') || /from\s+master\.checklist/i.test(file.content)) {
        masterChecklistMatches.push(file.path)
      }
    }
  }
  console.log('Files referencing master.checklist:', masterChecklistMatches)

  // Check public.nominee_pool vs employment.nominee_pool
  const publicNomineeMatches: string[] = []
  const employmentNomineeMatches: string[] = []
  for (const file of allFiles) {
    if (/public\.nominee_pool|public"\."nominee_pool|from\s+public\.nominee_pool/i.test(file.content)) {
      publicNomineeMatches.push(file.path)
    }
    if (/employment\.nominee_pool|employment"\."nominee_pool|from\s+employment\.nominee_pool/i.test(file.content)) {
      employmentNomineeMatches.push(file.path)
    }
  }
  console.log('Files referencing public.nominee_pool:', publicNomineeMatches)
  console.log('Files referencing employment.nominee_pool (count):', employmentNomineeMatches.length)
  console.log('Sample files referencing employment.nominee_pool:', employmentNomineeMatches.slice(0, 10))

  await db.$disconnect()
}

main()
