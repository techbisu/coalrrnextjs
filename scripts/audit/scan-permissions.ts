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

const TYPED_PERMISSION_PREFIX =
  /^(land|project|acquisition|proposal|payroll|pool|employment|form_|disbursement|ledger|admin|file|citizen|claim|rnr|workflow|audit|dashboard|milestone|possession|mobile|user|role|permission|document|edx|compensation|land_schedule|payment)\./

const LITERAL_REGEX = /['"]([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)['"]/g

const FALSE_POSITIVES = new Set([
  'audit.desc',
  'audit.loading',
  'audit.metadata_desc',
  'audit.metadata_title',
  'audit.title',
  'dashboard.active_roles',
  'dashboard.active_roles_desc',
  'dashboard.desc',
  'dashboard.title',
  'dashboard.total_users',
  'dashboard.total_users_delta',
  'proposal.review',
  'employment.edit',
  'document.generate',
])

function collectSourceFiles(dir: string): { path: string; content: string }[] {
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
      } else if (/\.(ts|tsx)$/.test(entry)) {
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
  try {
    const dbPermissions = await db.$queryRawUnsafe<any[]>(`SELECT permission_id, name FROM public.permission ORDER BY name;`)
    const dbPermNames = new Set(dbPermissions.map(p => p.name))
    console.log(`Live DB permissions count: ${dbPermissions.length}`)

    const sourceFiles = collectSourceFiles(join(ROOT, 'src'))
    const enforcedSites: Record<string, { sites: number; files: Set<string> }> = {}

    for (const file of sourceFiles) {
      const isAuthz =
        file.content.includes('authorizeApi') ||
        file.content.includes('authorizeModuleApi') ||
        file.path.endsWith('PermissionResolver.ts') ||
        file.content.includes('document.download_docx') ||
        file.content.includes('hasPermission') ||
        file.content.includes('usePermission') ||
        file.content.includes('can(') ||
        file.content.includes('canAny(')
      if (!isAuthz) continue

      const regex = new RegExp(LITERAL_REGEX.source, LITERAL_REGEX.flags)
      let match: RegExpExecArray | null
      while ((match = regex.exec(file.content)) !== null) {
        const candidate = match[1]
        if (!TYPED_PERMISSION_PREFIX.test(candidate)) continue
        if (FALSE_POSITIVES.has(candidate)) continue

        if (!enforcedSites[candidate]) {
          enforcedSites[candidate] = { sites: 0, files: new Set() }
        }
        enforcedSites[candidate].sites++
        enforcedSites[candidate].files.add(file.path)
      }
    }

    // Also extract explicit arguments to authorizeApi and authorizeModuleApi
    const callRegex = /authorize(?:Module)?Api\s*\(\s*(\[[^\]]+\]|'[^']+'|"[^"]+")/g
    const directCalls: Record<string, { sites: number; files: Set<string> }> = {}
    for (const file of sourceFiles) {
      const cr = new RegExp(callRegex.source, callRegex.flags)
      let m: RegExpExecArray | null
      while ((m = cr.exec(file.content)) !== null) {
        const raw = m[1]
        let items: string[] = []
        if (raw.startsWith('[')) {
          items = raw.slice(1, -1).split(',').map(s => s.trim().replace(/^['"]|['"]$/g, ''))
        } else {
          items = [raw.replace(/^['"]|['"]$/g, '')]
        }
        for (const itm of items) {
          if (!itm || itm.includes('${') || itm.includes('+')) continue
          if (!directCalls[itm]) directCalls[itm] = { sites: 0, files: new Set() }
          directCalls[itm].sites++
          directCalls[itm].files.add(file.path)
        }
      }
    }
    console.log(`Direct authorizeApi strings count: ${Object.keys(directCalls).length}`)
    const directUnseeded: { perm: string; sites: number; files: string[] }[] = []
    for (const [perm, data] of Object.entries(directCalls)) {
      if (!dbPermNames.has(perm)) {
        directUnseeded.push({ perm, sites: data.sites, files: [...data.files] })
      }
    }
    console.log(`Direct authorizeApi unseeded count: ${directUnseeded.length}`)
    console.table(directUnseeded.map(u => ({ perm: u.perm, sites: u.sites, files: u.files.join('; ') })))

  } catch (err) {
    console.error(err)
  } finally {
    await db.$disconnect()
  }
}

main()
