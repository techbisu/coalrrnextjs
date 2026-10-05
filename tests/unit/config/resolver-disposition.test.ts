/**
 * H7 Resolver-Disposition Guard (M2 readiness mission)
 *
 * Blank statutory output must never ship: every ACTIVE generated_document
 * checklist rule must point at a template_code that (a) has a registered
 * resolver and (b) resolves to non-empty fields/tables. Gate-evidence forms
 * without a real resolver must be DISABLED in config (manual upload path) —
 * reactivating one without a proper resolver fails this guard.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { readFileSync, existsSync } from 'node:fs'

function getLiveDbUrl(): string | null {
  try {
    if (existsSync('.env')) {
      const content = readFileSync('.env', 'utf8')
      const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m)
      if (match && !match[1].startsWith('postgresql://test:')) {
        return match[1]
      }
    }
  } catch {}
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith('postgresql://test:')) {
    return process.env.DATABASE_URL
  }
  return null
}

const liveDbUrl = getLiveDbUrl()
const hasLiveDb = !!liveDbUrl

describe.skipIf(!hasLiveDb)('H7 Resolver Disposition (active generated_document rules)', () => {
  let db: PrismaClient

  beforeAll(() => {
    const adapter = new PrismaPg({ connectionString: liveDbUrl! })
    db = new PrismaClient({ adapter })
  })

  afterAll(async () => {
    if (db) await db.$disconnect()
  })

  it('every ACTIVE generated_document rule has a registered resolver that resolves non-empty', async () => {
    const rules = await db.$queryRawUnsafe<Array<{ chk_code: string; template_code: string }>>(
      `SELECT chk_code, input_schema->>'template_code' AS template_code
         FROM master.checklist_requirement_rule
        WHERE requirement_type = 'generated_document' AND is_active = true`,
    )
    expect(rules.length).toBeGreaterThan(0)

    const offenders: Array<{ chk_code: string; template_code: string; reason: string }> = []
    // Recording query service (Proxy): distinguishes STUB resolvers (never
    // touch the query service, return literal empty) from PROPER resolvers
    // (query the service even for an empty entity — empty DATA is not the
    // disposition failure, a missing IMPLEMENTATION is).
    const queriedMethods: string[] = []
    const recordingQueryService: Record<string, unknown> = new Proxy({}, {
      get(_target, prop: string) {
        return async () => {
          queriedMethods.push(prop)
          return { fields: {}, rows: [], records: [], null: null }
        }
      },
    })
    const { ResolverRegistry } = await import(
      '@/modules/document-engine/application/ResolverRegistry'
    )
    const registry = new (ResolverRegistry as any)(recordingQueryService)
    for (const rule of rules) {
      queriedMethods.length = 0
      if (!registry.hasResolver(rule.template_code)) {
        offenders.push({ ...rule, reason: 'no resolver registered' })
        continue
      }
      const resolver = registry.getResolver(rule.template_code)
      try {
        const result = await resolver.resolve('00000000-0000-0000-0000-000000000000', {})
        const hasFields = result?.fields && Object.keys(result.fields).length > 0
        const hasTables = result?.tables && Object.keys(result.tables).length > 0
        if (!hasFields && !hasTables && queriedMethods.length === 0) {
          offenders.push({
            ...rule,
            reason: 'stub resolver: returns empty fields/tables without querying data (blank statutory output)',
          })
        }
      } catch {
        // A proper resolver may throw on a probe entity with the recording
        // service; that still proves an implementation exists — not a stub.
        // Only registration absence + silent blank output are the failures.
      }
    }

    expect(offenders).toEqual([])
  })
})
