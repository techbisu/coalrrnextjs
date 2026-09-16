import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'

describe('PanNumber Value Object', () => {
  const OLD_ENV = process.env

  beforeEach(() => {
    vi.resetModules()
    process.env = { ...OLD_ENV, PAN_HASH_PEPPER: 'test-pepper-12345678901234567890' }
  })

  it('rejects invalid PAN formats', () => {
    expect(PanNumber.create('ABC1234').isFailure).toBe(true)
    expect(PanNumber.create('ABCDE1234A').isFailure).toBe(true) // 4th char must be P, C, H, A, B, G, J, L, E, T, F
    expect(PanNumber.create('ABCXP1234A').isFailure).toBe(true) // Length is 10, wait, P is 4th char. Let's try 3rd char.
    // The regex is ^[A-Z]{3}[PCHABGJLETF]{1}[A-Z]{1}[0-9]{4}[A-Z]{1}$
    expect(PanNumber.create('1234567890').isFailure).toBe(true)
  })

  it('accepts and normalizes valid PAN', () => {
    const result = PanNumber.create('abcpd1234f') // lowercase, 4th char must be P (individual)
    expect(result.isSuccess).toBe(true)
    expect(result.value!.toStorable().pan_last4).toBe('234F')
  })

  it('never returns full PAN in toStorable', () => {
    const result = PanNumber.create('ABCPD1234F')
    const storable = result.value!.toStorable()
    expect(storable).not.toHaveProperty('pan')
    expect(storable.pan_last4).toBe('234F')
    expect(storable.pan_hash).toBeDefined()
    expect(storable.pan_hash).not.toContain('ABCPD1234F')
  })

  it('creates deterministic hashes for the same pepper', () => {
    const result1 = PanNumber.create('ABCPD1234F').value!.toStorable()
    const result2 = PanNumber.create('ABCPD1234F').value!.toStorable()
    expect(result1.pan_hash).toBe(result2.pan_hash)
  })

  it('creates different hashes for different peppers', async () => {
    const result1 = PanNumber.create('ABCPD1234F').value!.toStorable()
    process.env.PAN_HASH_PEPPER = 'different-pepper-12345678901234567890'
    // env is parsed at module load — reset modules and re-import so the fresh
    // env module picks up the new pepper value.
    vi.resetModules()
    const { PanNumber: FreshPanNumber } = await import('@/domain/value-objects/PanNumber')
    const result2 = FreshPanNumber.create('ABCPD1234F').value!.toStorable()
    expect(result1.pan_hash).not.toBe(result2.pan_hash)
  })

  it('Aadhaar hashing is deterministic', () => {
    const res1 = hashAadhaar('123456789012')
    const res2 = hashAadhaar('123456789012')
    expect(res1.aadhaar_hash).toBe(res2.aadhaar_hash)
    expect(res1.aadhaar_last4).toBe('9012')
  })
})
