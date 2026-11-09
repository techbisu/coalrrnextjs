import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { SEEDED_PERMISSIONS } from '../../prisma/seed/role.seed'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const OUT = join(ROOT, 'scripts', 'audit', 'out', 'permission-diff.json')
const SKIP = new Set(['node_modules', '.next', '.git', 'out', 'generated', 'scratch', 'examples', '.agents'])
const PREFIX = /^(land|project|acquisition|proposal|payroll|pool|employment|form_|disbursement|ledger|admin|file|citizen|claim|rnr|workflow|audit|dashboard|milestone|possession|mobile|user|role|permission|document|edx|compensation|land_schedule|payment)\./
const LITERAL = /['"]([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)['"]/g
const FALSE_POSITIVES = new Set(['audit.desc','audit.loading','audit.metadata_desc','audit.metadata_title','audit.title','dashboard.active_roles','dashboard.active_roles_desc','dashboard.desc','dashboard.title','dashboard.total_users','dashboard.total_users_delta','proposal.review','employment.edit','document.generate'])

function files(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue
    const p = join(dir, entry)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...files(p))
    else if (/\.(ts|tsx)$/.test(entry)) out.push(p)
  }
  return out
}

const defined = new Set<string>(SEEDED_PERMISSIONS as readonly string[])
const sites = new Map<string, Set<string>>()
for (const path of files(SRC)) {
  const content = readFileSync(path, 'utf8')
  const authz = ['authorizeApi','authorizeModuleApi','PermissionResolver.ts','document.download_docx','hasPermission','usePermission','can(','canAny('].some(x => content.includes(x))
  if (!authz) continue
  const re = new RegExp(LITERAL.source, LITERAL.flags)
  let match: RegExpExecArray | null
  while ((match = re.exec(content))) {
    const permission = match[1]
    if (!PREFIX.test(permission) || FALSE_POSITIVES.has(permission)) continue
    if (!sites.has(permission)) sites.set(permission, new Set())
    sites.get(permission)!.add(relative(ROOT, path).replace(/\\/g, '/'))
  }
}

const enforced = [...sites.keys()].sort()
const undefinedPermissions = enforced.filter(p => !defined.has(p)).sort()
mkdirSync(join(ROOT, 'scripts', 'audit', 'out'), { recursive: true })
writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), enforced_permissions: enforced, enforced_but_undefined: undefinedPermissions.map(permission => ({ permission, files: [...sites.get(permission)!].sort() })), defined_permission_count: defined.size }, null, 2) + '\n')
console.log(JSON.stringify({ output: OUT, enforced: enforced.length, undefined: undefinedPermissions.length }))
