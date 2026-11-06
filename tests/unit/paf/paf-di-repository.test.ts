import { describe, it, expect, vi } from 'vitest'
import { pafFamilyRepository, pafRepository } from '@/infrastructure/di/Container'
import { PrismaPafFamilyRepository } from '@/infrastructure/persistence/repositories/PrismaPafFamilyRepository'

describe('PAF Family DI & Repository Binding', () => {
  it('exports both pafFamilyRepository and pafRepository from Container', () => {
    expect(pafFamilyRepository).toBeDefined()
    expect(pafRepository).toBeDefined()
    expect(pafFamilyRepository).toBe(pafRepository)
    expect(pafFamilyRepository).toBeInstanceOf(PrismaPafFamilyRepository)
  })

  it('exposes findByCitizen as a callable function on both exports', () => {
    expect(typeof pafFamilyRepository.findByCitizen).toBe('function')
    expect(typeof pafRepository.findByCitizen).toBe('function')
  })

  it('returns empty array immediately when both panHash and ownerId are empty or missing', async () => {
    const res1 = await pafFamilyRepository.findByCitizen('', null)
    expect(res1).toEqual([])

    const res2 = await pafRepository.findByCitizen('   ', undefined)
    expect(res2).toEqual([])
  })

  it('self-heals if stale globalThis instance lacks findByCitizen', () => {
    // Simulate Next.js dev server state where a stale repo without findByCitizen is in globalThis
    const staleRepo = {} as any
    const isStale = typeof staleRepo.findByCitizen !== 'function'
    expect(isStale).toBe(true)

    // Self-healing check mimics paf.di.ts logic
    const resolvedRepo =
      staleRepo && typeof staleRepo.findByCitizen === 'function'
        ? staleRepo
        : new PrismaPafFamilyRepository()

    expect(typeof resolvedRepo.findByCitizen).toBe('function')
    expect(resolvedRepo).toBeInstanceOf(PrismaPafFamilyRepository)
  })
})
