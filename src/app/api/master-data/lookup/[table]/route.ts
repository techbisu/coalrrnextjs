import { NextRequest, NextResponse } from 'next/server'
import { Container } from '@/core/di/Container'
import { MASTER_LOOKUP_LIMITS, MASTER_REGISTRY } from '@/core/config/master.config'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { unauthorized } from '@/app/api/_lib'

/**
 * A mouza lookup is "scoped" when the caller supplies a search term, an explicit
 * id list, a parent/cadastral filter, or a project code (`proj_cd`). An unscoped
 * mouza lookup would stream the entire ~10k-row master, so it is short-circuited
 * to an empty option set.
 *
 * `mouza_lgd` and `proj_cd` are part of the whitelist because project-scoped
 * pickers filter by the project's approved mouza LGDs (`master.proj_aprv_location`)
 * rather than by block/district/state.
 */
export function isMouzaLookupScoped(searchParams: URLSearchParams): boolean {
  if (searchParams.get('q')?.trim() || searchParams.get('search')?.trim()) return true
  if (searchParams.get('values')?.trim()) return true
  return ['block_lgd', 'district_lgd', 'state_lgd', 'mouza_lgd', 'proj_cd'].some((key) =>
    Boolean(searchParams.get(key)?.trim())
  )
}

/**
 * Page size for a lookup. A scoped lookup is already bounded by its filter, so it
 * returns the full requested set; a search returns a small page; a scoped mouza
 * list returns as many rows as LGDs were requested or resolved for a project
 * (capped by MASTER_LOOKUP_LIMITS.maxTake).
 */
export function resolveLookupTake(params: {
  limitParam?: string | null
  searchTerm?: string | null
  normalizedTable: string
  mouzaLgdCsv?: string | null
  approvedMouzaCount?: number | null
}): number {
  const { limitParam, searchTerm, normalizedTable, mouzaLgdCsv, approvedMouzaCount } = params

  if (limitParam) {
    const parsedLimit = parseInt(limitParam, 10)
    if (!Number.isNaN(parsedLimit)) {
      return Math.min(Math.max(1, parsedLimit), MASTER_LOOKUP_LIMITS.maxTake)
    }
  }
  if (searchTerm) return MASTER_LOOKUP_LIMITS.searchPageSize
  if (normalizedTable !== 'mouza') return MASTER_LOOKUP_LIMITS.maxTake

  if (mouzaLgdCsv) {
    const requested = mouzaLgdCsv.split(',').filter((value) => value.trim() !== '').length
    if (requested > 0) return Math.min(requested, MASTER_LOOKUP_LIMITS.maxTake)
  }

  if (approvedMouzaCount && approvedMouzaCount > 0) {
    return Math.min(approvedMouzaCount, MASTER_LOOKUP_LIMITS.maxTake)
  }

  return MASTER_LOOKUP_LIMITS.defaultMouzaPageSize
}

/**
 * Master data lookup API.
 *
 * Returns the FULL dataset for the given table + dependency filters.
 * Search / filtering is done CLIENT-SIDE in MasterAutocomplete — no search param is accepted here.
 * Results are cached by React Query for 1 hour per dependency set.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params
  const user = await getCurrentUser()
  const citizen = user ? null : await getCurrentCitizen()

  // Standard lookup tables used across forms (state, district, block, village, mouza, caste, etc.)
  const normalizedTable = table === 'projects' ? 'project' : table.toLowerCase()
  const isLookupTable = Boolean(MASTER_REGISTRY[normalizedTable])

  if (!user && !citizen && !isLookupTable) {
    return unauthorized()
  }

  try {
    const { searchParams } = new URL(req.url)
    const config = MASTER_REGISTRY[normalizedTable]
    if (!config) {
      return NextResponse.json({ options: [] })
    }

    const modelName = config.modelName
    const primaryKey = config.primaryKey

    // Auto-detect label column (usually _en or name)
    const labelCol = config.columns.find(c =>
      c.type === 'string' &&
      (c.key.endsWith('_en') || c.key.includes('name') || c.key.includes('type') ||
       c.key.includes('class') || c.key.includes('method') || c.key.includes('use') ||
       c.key.includes('description'))
    )
    const labelKey = labelCol ? labelCol.key : config.columns[1].key

    const pkConfig = config.columns.find(c => c.key === primaryKey)
    const pkIsNumeric = pkConfig?.type === 'number'

    const searchTerm = searchParams.get('q')?.trim() || searchParams.get('search')?.trim()
    const valuesParam = searchParams.get('values')
    const limitParam = searchParams.get('limit') || searchParams.get('take')
    const projCdParam = searchParams.get('proj_cd')?.trim()

    // Unscoped mouza lookups would stream all 10,000 mouzas into memory — refuse them.
    // Scoped lookups (search, values, block/district/state, proj_cd, or mouza_lgd) are served.
    if (normalizedTable === 'mouza' && !isMouzaLookupScoped(searchParams)) {
      return NextResponse.json({ options: [] })
    }

    let approvedMouzaLgds: bigint[] | null = null
    if (normalizedTable === 'mouza' && projCdParam) {
      approvedMouzaLgds =
        await Container.masterLookupRepository.getApprovedMouzaLgdsByProject(projCdParam)
      if (approvedMouzaLgds.length === 0) {
        return NextResponse.json({ options: [] })
      }
    }

    // Build where clause: activeOnly + cascade dependency filters + search query + selected values
    const buildWhere = (useBigInt: boolean) => {
      const filters: any = {}

      // Active-only filter
      if (searchParams.get('activeOnly') === 'true' && config.columns.some(c => c.key === 'is_active')) {
        filters.is_active = true
      }

      // Locked-only filter (e.g. baseline-locked projects)
      if (searchParams.get('lockedOnly') === 'true' && config.columns.some(c => c.key === 'lockedAt' || c.key === 'locked_at')) {
        filters.lockedAt = { not: null }
      }

      // Search term filtering across searchKeys or primaryKey
      if (searchTerm) {
        const searchKeys = config.searchKeys || [labelKey]
        const orConditions: any[] = searchKeys.map((k) => ({
          [k]: { contains: searchTerm, mode: 'insensitive' },
        }))
        if (!isNaN(Number(searchTerm)) && pkIsNumeric) {
          orConditions.push({
            [primaryKey]: useBigInt ? BigInt(searchTerm) : Number(searchTerm),
          })
        }
        filters.OR = orConditions
      }

      // Cascade dependency filters (e.g. district_lgd=704 → filter blocks by district)
      searchParams.forEach((value, rawKey) => {
        if (
          rawKey === 'values' ||
          rawKey === 'activeOnly' ||
          rawKey === 'lockedOnly' ||
          rawKey === 'ignore_scope' ||
          rawKey === 'proj_cd' ||
          rawKey === 'q' ||
          rawKey === 'search' ||
          rawKey === 'limit' ||
          rawKey === 'take' ||
          !value
        ) {
          return
        }
        const key = rawKey === 'role' && config.modelName === 'user' ? 'designation' : rawKey
        const colConfig = config.columns.find(c => c.key === key)
        if (!colConfig) return

        if (value.includes(',')) {
          const list = value.split(',').filter(Boolean)
          filters[key] = colConfig?.type === 'number'
            ? { in: list.map(v => useBigInt ? BigInt(v) : Number(v)) }
            : { in: list }
        } else if (value === 'null') {
          filters[key] = null
        } else if (colConfig.type === 'string') {
          filters[key] = { contains: value, mode: 'insensitive' }
        } else {
          filters[key] = colConfig?.type === 'number'
            ? (useBigInt ? BigInt(value) : Number(value))
            : value
        }
      })

      // Project-scoped mouza filter from master.proj_aprv_location; intersect cleanly via AND if mouza_lgd is also present
      if (approvedMouzaLgds && approvedMouzaLgds.length > 0) {
        const scopedLgds = approvedMouzaLgds.map((lgd) =>
          useBigInt ? BigInt(lgd) : Number(lgd)
        )
        if (filters.mouza_lgd !== undefined) {
          filters.AND = [...(filters.AND ?? []), { mouza_lgd: { in: scopedLgds } }]
        } else {
          filters.mouza_lgd = { in: scopedLgds }
        }
      }

      // Selected values param — ensures pre-selected items always appear in Edit mode
      const valuesList = valuesParam ? valuesParam.split(',').filter(Boolean) : []

      if (valuesList.length > 0) {
        const parsedValues = valuesList.map(v => {
          if (pkIsNumeric) return useBigInt ? BigInt(v) : Number(v)
          if (pkConfig?.type === 'boolean') return v === 'true'
          return v
        })
        if (Object.keys(filters).length === 0) {
          return { [primaryKey]: { in: parsedValues } }
        }
        // OR: base filters OR forced PK match (so selected labels always resolve)
        return { OR: [filters, { [primaryKey]: { in: parsedValues } }] }
      }

      return filters
    }

    const take = resolveLookupTake({
      limitParam,
      searchTerm,
      normalizedTable,
      mouzaLgdCsv: searchParams.get('mouza_lgd'),
      approvedMouzaCount: approvedMouzaLgds?.length ?? null,
    })

    const records = await Container.masterLookupRepository.findLookupRecords({
      modelName,
      whereWithBigInt: buildWhere(true),
      whereWithNumber: buildWhere(false),
      orderBy: { [labelKey]: 'asc' },
      take,
    })

    const options = records.map((r: any) => ({
      value: String(r[primaryKey]), // BigInt → string safely
      label: config.labelFormat ? config.labelFormat(r) : String(r[labelKey]),
      data: Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])
      )
    }))

    return NextResponse.json({ options })
  } catch (error: any) {
    console.error('Master data lookup error:', error.message)
    return NextResponse.json({ error: 'Failed to retrieve options' }, { status: 500 })
  }
}
