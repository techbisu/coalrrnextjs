import { describe, it, expect, vi } from 'vitest'
import {
  isMouzaLookupScoped,
  resolveLookupTake,
} from '@/app/api/master-data/lookup/[table]/route'

// The route module imports auth/DI singletons; the helpers under test are pure.
vi.mock('@/core/di/Container', () => ({ Container: {} }))
vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/citizen-auth', () => ({ getCurrentCitizen: vi.fn() }))

describe('Mouza lookup scope guard', () => {
  it('treats a project-scoped mouza_lgd IN-filter as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('mouza_lgd=340012,340013'))).toBe(true)
  })

  it('treats a single mouza_lgd filter as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('mouza_lgd=340012&activeOnly=true'))).toBe(true)
  })

  it('treats block/district/state cascades and search terms as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('block_lgd=2798'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('district_lgd=704'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('state_lgd=19'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('q=Kot'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('values=340012'))).toBe(true)
  })

  it('rejects an unscoped mouza lookup so the full master is never streamed', () => {
    expect(isMouzaLookupScoped(new URLSearchParams(''))).toBe(false)
    expect(isMouzaLookupScoped(new URLSearchParams('activeOnly=true'))).toBe(false)
  })
})

describe('Lookup take resolution', () => {
  it('returns exactly the number of requested project mouzas, not the 50-row default', () => {
    const csv = Array.from({ length: 120 }, (_, i) => String(340000 + i)).join(',')
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: csv,
      })
    ).toBe(120)
  })

  it('keeps a small page for search-driven lookups', () => {
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: 'Kot',
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(50)
  })

  it('honours an explicit limit and caps it at 2000', () => {
    expect(
      resolveLookupTake({
        limitParam: '25',
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(25)
    expect(
      resolveLookupTake({
        limitParam: '5000',
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(2000)
  })

  it('keeps 50 for an unscoped mouza request and 2000 for other masters', () => {
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(50)
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'landtype',
        mouzaLgdCsv: null,
      })
    ).toBe(2000)
  })
})
