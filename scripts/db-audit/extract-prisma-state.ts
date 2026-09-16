/**
 * db-audit: extract-prisma-state.ts  —  READ-ONLY (parses prisma/schema.prisma)
 *
 * Parses the Prisma datamodel into JSON: models, table/schema mappings,
 * fields (name/type/nullability/@map), relations (fields/references/actions),
 * enums, indexes/uniques, and the datasource schema list.
 *
 * Usage: bun scripts/db-audit/extract-prisma-state.ts
 * Output: scripts/db-audit/out/prisma-state.json
 */
import { readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Run from project root: bun scripts/db-audit/extract-prisma-state.ts
const ROOT = process.cwd()
const SCHEMA = join(ROOT, 'prisma', 'schema.prisma')
const OUT = join(ROOT, 'scripts', 'db-audit', 'out', 'prisma-state.json')

type Field = {
  name: string; type: string; optional: boolean
  column: string; is_id: boolean; default: string | null
}
type Relation = {
  name: string | null; fields: string[]; references: string[]
  on_delete: string | null; on_update: string | null; fk_map: string | null
  owner_model: string; target_model: string
}
type Model = {
  name: string; table: string; schema: string
  fields: Field[]
  relations: Relation[]
  indexes: string[]; uniques: string[]
}

function parseModelAttributes(attrs: string, models: Map<string, Model>): Relation[] {
  const rels: Relation[] = []
  const re = /@relation\s*\(([\s\S]*?)\)\s*(?=@|$)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(attrs)) !== null) {
    const body = m[1]
    const nameM = body.match(/"([^"]+)"/)
    const fieldsM = body.match(/fields:\s*\[([^\]]*)\]/)
    const refsM = body.match(/references:\s*\[([^\]]*)\]/)
    const delM = body.match(/onDelete:\s*(\w+)/)
    const updM = body.match(/onUpdate:\s*(\w+)/)
    const mapM = body.match(/map:\s*"([^"]+)"/)
    rels.push({
      name: nameM ? nameM[1] : null,
      fields: fieldsM ? fieldsM[1].split(',').map((s) => s.trim()).filter(Boolean) : [],
      references: refsM ? refsM[1].split(',').map((s) => s.trim()).filter(Boolean) : [],
      on_delete: delM ? delM[1] : null,
      on_update: updM ? updM[1] : null,
      fk_map: mapM ? mapM[1] : null,
      owner_model: '', // filled by caller
      target_model: '', // filled by caller
    })
  }
  return rels
}

function main() {
  const raw = readFileSync(SCHEMA, 'utf8')
  const lines = raw.split(/\r?\n/)

  // datasource
  const schemasM = raw.match(/schemas\s*=\s*\[([^\]]+)\]/)
  const datasourceSchemas = schemasM
    ? schemasM[1].split(',').map((s) => s.trim().replace(/["']/g, '')).filter(Boolean)
    : []

  const models = new Map<string, Model>()
  const enums: { name: string; schema: string; values: string[] }[] = []

  let current: Model | null = null
  let currentEnum: { name: string; schema: string; values: string[] } | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    const modelM = line.match(/^model\s+(\w+)\s*\{/)
    if (modelM) {
      current = {
        name: modelM[1], table: modelM[1], schema: 'public',
        fields: [], relations: [], indexes: [], uniques: [],
      }
      models.set(modelM[1], current)
      continue
    }
    if (/^enum\s+\w+\s*\{/.test(line)) {
      const n = line.match(/^enum\s+(\w+)/)![1]
      currentEnum = { name: n, schema: 'public', values: [] }
      continue
    }
    if (/^enum\s/.test(line)) { currentEnum = null; continue }
    if (currentEnum && /^\s*\w+\s*$/.test(line)) { currentEnum.values.push(line.trim()); continue }
    if (currentEnum && /^\}/.test(line)) { enums.push(currentEnum); currentEnum = null; continue }

    if (current) {
      if (/^\}/.test(line)) {
        current = null
        continue
      }
      // model-level attributes may wrap; handle @@map/@@schema/@@index/@@unique on any line
      const mapM = line.match(/@@map\("([^"]+)"\)/)
      if (mapM) current.table = mapM[1]
      const schM = line.match(/@@schema\("([^"]+)"\)/)
      if (schM) current.schema = schM[1]
      const idxM = line.match(/@@index\(\[([^\]]*)\][^)]*\)/g)
      if (idxM) for (const x of idxM) current.indexes.push(x)
      const unqM = line.match(/@@unique\(\[([^\]]*)\][^)]*\)/g)
      if (unqM) for (const x of unqM) current.uniques.push(x)

      // field lines: two-space indent; 4+-space = continuation of previous field
      const fieldM = line.match(/^ {2}(\w+)\s+([A-Za-z_]\w*(?:\[\])?)(\?)?\s*(.*)$/)
      if (fieldM && !/^\s{4,}/.test(line) && !line.includes('@@')) {
        const attrsRest = line.slice(line.indexOf(fieldM[4]))
        // gather continuation lines
        let j = i + 1
        let attrs = fieldM[4]
        while (j < lines.length && /^ {5,}/.test(lines[j])) {
          attrs += ' ' + lines[j].trim()
          j++
        }
        const colM = attrs.match(/@map\("([^"]+)"\)/)
        const defM = attrs.match(/@default\(([^)]+)\)/)
        const isId = /@id/.test(attrs)
        const field: Field = {
          name: fieldM[1],
          type: fieldM[2],
          optional: !!fieldM[3],
          column: colM ? colM[1] : fieldM[1],
          is_id: isId || (attrsRest.includes('@id')),
          default: defM ? defM[1] : null,
        }
        current.fields.push(field)
        const rels = parseModelAttributes(attrs, models)
        for (const r of rels) {
          r.owner_model = current.name
          r.target_model = field.type.replace('[]', '')
          current.relations.push(r)
        }
      }
    }
  }

  const modelList = [...models.values()]
  const out = {
    extracted_at: new Date().toISOString(),
    schema_file: SCHEMA,
    schema_file_mtime: statSync(SCHEMA).mtime.toISOString(),
    datasource_schemas: datasourceSchemas,
    model_count: modelList.length,
    models: modelList,
    enums,
  }
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(out, null, 2))
  console.log(`✔ wrote ${OUT}`)
  console.log(`  models=${modelList.length} enums=${enums.length} datasource_schemas=[${datasourceSchemas.join(',')}]`)
  const bySchema: Record<string, number> = {}
  for (const m of modelList) bySchema[m.schema] = (bySchema[m.schema] ?? 0) + 1
  console.log('  models by @@schema:', JSON.stringify(bySchema))
  const fkCount = modelList.reduce((n, m) => n + m.relations.filter((r) => r.fields.length > 0).length, 0)
  console.log(`  fk-bearing relations=${fkCount}`)
}

main()
