import 'dotenv/config'
import * as fs from 'fs'
import * as path from 'path'
import { Client } from 'pg'
import { resolveDatabaseUrl } from '../../src/core/config/database.config'

// 1. Parse translations.seed.ts to extract all seeded keys and translations
function extractSeededTranslations() {
  const seedFile = fs.readFileSync(path.join(process.cwd(), 'prisma/seed/translations.seed.ts'), 'utf-8')
  
  // We can evaluate the translations object in translations.seed.ts or parse it
  // Notice in translations.seed.ts lines 23-1184: const translations = { ... }
  const startIdx = seedFile.indexOf('const translations = {')
  const endIdx = seedFile.indexOf('  // Additional 498 application translation keys')
  if (startIdx === -1 || endIdx === -1) {
    throw new Error('Could not locate translations object in translations.seed.ts')
  }
  const objCode = seedFile.substring(startIdx, endIdx)
  
  // Also extract additionalTranslations if present
  let additional: Record<string, Record<string, { en: string; hi: string }>> = {}
  const addStartIdx = seedFile.indexOf('const additionalTranslations: Record<string, Record<string, { en: string; hi: string }>> = {')
  const addEndIdx = seedFile.indexOf('  const langs: Record<string, string> = { en: enLang.language_id')
  if (addStartIdx !== -1 && addEndIdx !== -1) {
    const addCode = seedFile.substring(addStartIdx, addEndIdx).trim()
    const cleaned = addCode.replace(/^const additionalTranslations[^=]*=\s*/, '')
    try {
      additional = JSON.parse(cleaned)
    } catch (e) {
      console.error('Failed to parse additionalTranslations JSON:', e)
    }
  }
  
  // Create an evaluator function
  const fn = new Function(`${objCode}; return translations;`)
  const translations = fn()

  // Flatten like seedTranslations does
  const seededByModuleKey: Record<string, { module: string, key: string, en?: string, hi?: string, bn?: string }> = {}

  for (const [moduleName, entities] of Object.entries(translations)) {
    const flatten = (obj: any, prefix = ''): { key: string, values: any }[] => {
      let result: { key: string, values: any }[] = []
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && ('en' in v || 'hi' in v || 'bn' in v)) {
          result.push({ key: prefix + k, values: v })
        } else if (v && typeof v === 'object') {
          result = result.concat(flatten(v, prefix + k + '.'))
        }
      }
      return result
    }

    const flatKeys = flatten(entities)
    for (const { key, values } of flatKeys) {
      const fullModuleKey = `${moduleName}::${key}`
      seededByModuleKey[fullModuleKey] = {
        module: moduleName,
        key: key,
        en: values.en,
        hi: values.hi,
        bn: values.bn
      }
    }
  }

  // Merge additional translations
  for (const [moduleName, keys] of Object.entries(additional)) {
    for (const [key, values] of Object.entries(keys)) {
      const fullModuleKey = `${moduleName}::${key}`
      seededByModuleKey[fullModuleKey] = {
        module: moduleName,
        key: key,
        en: values.en,
        hi: values.hi
      }
    }
  }

  return seededByModuleKey
}

// 2. Scan codebase for translation keys
interface CodeKeyUsage {
  file: string
  line: number
  rawKey: string
  inferredModule: string
  inferredKey: string
  fullResolvedKey: string // module::key
  context: string
}

function scanCodebaseForKeys(): CodeKeyUsage[] {
  const root = process.cwd()
  const usages: CodeKeyUsage[] = []

  const KNOWN_MODULES = [
    'common', 'project_master', 'admin', 'iam', 'auth', 'land_acquisition', 
    'payroll_builder', 'paf_census', 'disbursement', 'employment', 'employment_wizard',
    'form_i_wizard', 'payment_ledger', 'workflow_inbox', 'roles', 'Dashboard', 'forms',
    'documentUploader', 'pages', 'error', 'profile', 'project'
  ]

  function walkDir(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (['node_modules', '.next', '.git', 'dist', 'build', '.agent-memory', 'scratch'].includes(entry.name)) {
          continue
        }
        walkDir(fullPath)
      } else if (entry.isFile() && /\.(tsx|ts|jsx|js)$/.test(entry.name)) {
        // Skip seed files, test files, migration files, scripts
        if (
          fullPath.includes('prisma' + path.sep + 'seed') ||
          fullPath.includes('prisma' + path.sep + 'migrations') ||
          fullPath.includes('scripts' + path.sep) ||
          fullPath.includes('.test.') ||
          fullPath.includes('.spec.')
        ) {
          continue
        }
        scanFile(fullPath)
      }
    }
  }

  function scanFile(filePath: string) {
    const content = fs.readFileSync(filePath, 'utf-8')
    const relPath = path.relative(root, filePath).replace(/\\/g, '/')
    const lines = content.split('\n')

    // Find default module from useAppTranslation('...')
    // e.g. const t = useAppTranslation('land_acquisition')
    // e.g. const t = useAppTranslation()
    let defaultModule = ''
    const hookMatch = content.match(/useAppTranslation\(\s*['"`]([^'"`]+)['"`]\s*\)/)
    if (hookMatch) {
      defaultModule = hookMatch[1]
    }
    // Also check useTranslations('...')
    const nextIntlMatch = content.match(/useTranslations\(\s*['"`]([^'"`]+)['"`]\s*\)/)
    if (nextIntlMatch) {
      defaultModule = nextIntlMatch[1]
    }

    // Regex to match translation calls:
    // t('key'), t("key"), t(`key`), trans('key')
    // We want to avoid variables like t(someVar)
    const regex = /\b(?:t|trans)\(\s*(['"`])([a-zA-Z0-9_.-]+)\1/g

    lines.forEach((lineText, idx) => {
      let match: RegExpExecArray | null
      while ((match = regex.exec(lineText)) !== null) {
        const rawKey = match[2]
        
        // Skip trivial non-keys (e.g. single words that are not dot-notated and not known keys)
        // Resolve module and key:
        let inferredModule = defaultModule || 'common'
        let inferredKey = rawKey

        const prefix = rawKey.split('.')[0]
        if (KNOWN_MODULES.includes(prefix)) {
          inferredModule = prefix
          inferredKey = rawKey.substring(prefix.length + 1)
        } else if (defaultModule && defaultModule.length > 0) {
          inferredModule = defaultModule
          inferredKey = rawKey
        } else {
          // If no default module, check if rawKey has dot notation
          if (rawKey.includes('.')) {
            // First part might be a module or namespace
            inferredModule = prefix
            inferredKey = rawKey.substring(prefix.length + 1)
          } else {
            inferredModule = 'common'
            inferredKey = rawKey
          }
        }

        usages.push({
          file: relPath,
          line: idx + 1,
          rawKey,
          inferredModule,
          inferredKey,
          fullResolvedKey: `${inferredModule}::${inferredKey}`,
          context: lineText.trim().substring(0, 100)
        })
      }
    })
  }

  walkDir(path.join(root, 'src'))
  return usages
}

async function runAudit() {
  console.log('=== STARTING EXHAUSTIVE I18N & DATABASE AUDIT ===')

  // 1. Extract Seeded Translations
  const seeded = extractSeededTranslations()
  const seededKeys = Object.keys(seeded)
  console.log(`Found ${seededKeys.length} total distinct (module, key) entries in translations.seed.ts`)

  // Check language parity in seed
  const missingHindiInSeed: string[] = []
  const missingBengaliInSeed: string[] = []
  const hasHindiInSeed: string[] = []
  const hasBengaliInSeed: string[] = []

  for (const [k, data] of Object.entries(seeded)) {
    if (!data.hi || data.hi.trim() === '') {
      missingHindiInSeed.push(k)
    } else {
      hasHindiInSeed.push(k)
    }

    if (!data.bn || data.bn.trim() === '') {
      missingBengaliInSeed.push(k)
    } else {
      hasBengaliInSeed.push(k)
    }
  }

  console.log(`Seed Language Parity:`)
  console.log(`- English: ${seededKeys.length} keys`)
  console.log(`- Hindi: ${hasHindiInSeed.length} present, ${missingHindiInSeed.length} MISSING/EMPTY (${((missingHindiInSeed.length / seededKeys.length) * 100).toFixed(1)}%)`)
  console.log(`- Bengali: ${hasBengaliInSeed.length} present, ${missingBengaliInSeed.length} MISSING/EMPTY (${((missingBengaliInSeed.length / seededKeys.length) * 100).toFixed(1)}%)`)

  // 2. Scan Codebase
  const codeUsages = scanCodebaseForKeys()
  console.log(`\nFound ${codeUsages.length} translation key usages across src/`)
  
  const uniqueCodeKeys = new Map<string, CodeKeyUsage[]>()
  for (const usage of codeUsages) {
    if (!uniqueCodeKeys.has(usage.fullResolvedKey)) {
      uniqueCodeKeys.set(usage.fullResolvedKey, [])
    }
    uniqueCodeKeys.get(usage.fullResolvedKey)!.push(usage)
  }
  console.log(`Distinct (module, key) referenced in code: ${uniqueCodeKeys.size}`)

  // 3. Connect to DB and fetch all DB records
  const client = new Client({ connectionString: resolveDatabaseUrl() })
  await client.connect()

  const dbRowsRes = await client.query(`
    SELECT t.module, t.key, l.code as lang_code, t.value
    FROM public.translation t
    JOIN public.language l ON t.language_id = l.language_id;
  `)
  await client.end()

  const dbByModuleKeyLang = new Map<string, Set<string>>()
  const allDbModuleKeys = new Set<string>()

  for (const row of dbRowsRes.rows) {
    const mk = `${row.module}::${row.key}`
    allDbModuleKeys.add(mk)
    if (!dbByModuleKeyLang.has(mk)) {
      dbByModuleKeyLang.set(mk, new Set())
    }
    dbByModuleKeyLang.get(mk)!.add(row.lang_code)
  }

  console.log(`Distinct (module, key) present in DB: ${allDbModuleKeys.size}`)

  // 4. Cross-Comparison Analysis
  
  // A. Keys used in Code but completely missing from DB
  const codeKeysMissingInDb: { mk: string, sample: CodeKeyUsage, occurrences: number }[] = []
  // Also check if they might match under 'common' or without module
  for (const [mk, usages] of uniqueCodeKeys.entries()) {
    const [mod, key] = mk.split('::')
    const inDb = allDbModuleKeys.has(mk) || allDbModuleKeys.has(`common::${key}`) || allDbModuleKeys.has(`common::${mod}.${key}`)
    if (!inDb) {
      codeKeysMissingInDb.push({
        mk,
        sample: usages[0],
        occurrences: usages.length
      })
    }
  }

  // B. Keys used in Code but missing from translations.seed.ts
  const codeKeysMissingInSeed: { mk: string, sample: CodeKeyUsage, occurrences: number }[] = []
  for (const [mk, usages] of uniqueCodeKeys.entries()) {
    const [mod, key] = mk.split('::')
    const inSeed = seeded[mk] || seeded[`common::${key}`] || seeded[`common::${mod}.${key}`]
    if (!inSeed) {
      codeKeysMissingInSeed.push({
        mk,
        sample: usages[0],
        occurrences: usages.length
      })
    }
  }

  // C. Keys in DB missing Hindi
  const dbKeysMissingHindi: string[] = []
  const dbKeysMissingBengali: string[] = []
  for (const mk of allDbModuleKeys) {
    const langs = dbByModuleKeyLang.get(mk)!
    if (!langs.has('hi')) {
      dbKeysMissingHindi.push(mk)
    }
    if (!langs.has('bn')) {
      dbKeysMissingBengali.push(mk)
    }
  }

  // D. Group missing keys by module
  const missingByModule: Record<string, string[]> = {}
  for (const item of codeKeysMissingInDb) {
    const mod = item.sample.inferredModule
    if (!missingByModule[mod]) missingByModule[mod] = []
    missingByModule[mod].push(item.mk)
  }

  // 5. Output Results Summary
  console.log('\n================ AUDIT SUMMARY ================')
  console.log(`1. Total distinct keys in DB: ${allDbModuleKeys.size}`)
  console.log(`2. Total distinct keys in seed: ${seededKeys.length}`)
  console.log(`3. Total distinct keys referenced in code: ${uniqueCodeKeys.size}`)
  console.log(`4. Code keys MISSING in DB: ${codeKeysMissingInDb.length}`)
  console.log(`5. Code keys MISSING in translations.seed.ts: ${codeKeysMissingInSeed.length}`)
  console.log(`6. DB keys missing Hindi (hi): ${dbKeysMissingHindi.length} / ${allDbModuleKeys.size} (${((dbKeysMissingHindi.length / allDbModuleKeys.size) * 100).toFixed(1)}%)`)
  console.log(`7. DB keys missing Bengali (bn): ${dbKeysMissingBengali.length} / ${allDbModuleKeys.size} (${((dbKeysMissingBengali.length / allDbModuleKeys.size) * 100).toFixed(1)}%)`)

  // Save detailed audit JSON
  const report = {
    summary: {
      totalDistinctDbKeys: allDbModuleKeys.size,
      totalDistinctSeedKeys: seededKeys.length,
      totalCodeUsages: codeUsages.length,
      totalDistinctCodeKeys: uniqueCodeKeys.size,
      codeKeysMissingInDbCount: codeKeysMissingInDb.length,
      codeKeysMissingInSeedCount: codeKeysMissingInSeed.length,
      dbKeysMissingHindiCount: dbKeysMissingHindi.length,
      dbKeysMissingBengaliCount: dbKeysMissingBengali.length,
      seedKeysMissingHindiCount: missingHindiInSeed.length,
      seedKeysMissingBengaliCount: missingBengaliInSeed.length
    },
    codeKeysMissingInDb: codeKeysMissingInDb.map(c => ({
      moduleKey: c.mk,
      occurrences: c.occurrences,
      file: c.sample.file,
      line: c.sample.line,
      rawKey: c.sample.rawKey,
      context: c.sample.context
    })),
    codeKeysMissingInSeed: codeKeysMissingInSeed.map(c => ({
      moduleKey: c.mk,
      occurrences: c.occurrences,
      file: c.sample.file,
      line: c.sample.line,
      rawKey: c.sample.rawKey,
      context: c.sample.context
    })),
    dbKeysMissingHindi: dbKeysMissingHindi.slice(0, 100),
    seedKeysMissingHindiSample: missingHindiInSeed.slice(0, 100),
    missingByModule
  }

  const outPath = path.join(process.cwd(), 'scripts/audit/out/translation-audit-report.json')
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
  console.log(`\nDetailed JSON report written to: ${outPath}`)
}

runAudit().catch(console.error)
