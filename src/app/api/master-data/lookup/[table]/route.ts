import { NextRequest, NextResponse } from 'next/server'
import { Container } from '@/core/di/Container'
import { MASTER_REGISTRY } from '@/core/config/master.config'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { unauthorized } from '@/app/api/_lib'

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

    // If mouza lookup without any search query, values, or cascade parent filters:
    // Do NOT load all 10,000 mouzas into memory!
    if (
      normalizedTable === 'mouza' &&
      !searchTerm &&
      !valuesParam &&
      !searchParams.get('block_lgd') &&
      !searchParams.get('district_lgd') &&
      !searchParams.get('state_lgd')
    ) {
      return NextResponse.json({ options: [] })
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
          rawKey === 'ignore_scope' ||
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

    const take = limitParam
      ? Math.min(Math.max(1, parseInt(limitParam, 10)), 2000)
      : searchTerm
      ? 50
      : normalizedTable === 'mouza'
      ? 50
      : 2000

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
