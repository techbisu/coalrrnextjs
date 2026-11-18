import { describe, it, expect, vi } from 'vitest'
import { PafId } from '@/domain/value-objects/PafId'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'
import { PrismaPafFamilyRepository } from '@/infrastructure/persistence/repositories/PrismaPafFamilyRepository'
import { db } from '@/lib/db'
import fs from 'fs'
import path from 'path'

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    acq_proposal: {
      findUnique: vi.fn(),
    },
    paf_family: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}))

describe('Section 4: PAF Format Guarantees & Lifecycle Pins (DEC-11, BR-36)', () => {
  describe('4c. Round-Trip Guarantee', () => {
    it('executes full roundtrip: generate -> validate -> card render (spaced) -> unspaced input -> validate', () => {
      const areaCd = '4101'
      // 1. Generate canonical 16-digit stored string
      const pafId = PafId.generate(areaCd)
      expect(pafId).toMatch(/^\d{16}$/)
      expect(PafId.validate(pafId)).toBe(true)

      // 2. Format for presentation (4-4-4-4 Aadhaar spacing)
      const spaced = PafCardFormatter.formatDisplay(pafId)
      expect(spaced).toMatch(/^\d{4} \d{4} \d{4} \d{4}$/)
      expect(spaced.replace(/\s/g, '')).toBe(pafId)

      // Card formatter security identifier equals the spaced representation
      const cardModel = PafCardFormatter.formatCard({ paf_id: pafId })
      expect(cardModel.securityIdentifier).toBe(spaced)
      expect(cardModel.pafId).toBe(pafId)

      // 3. Typed back by user into portal or API search input (spaces or raw)
      const parsedFromSpaced = PafCodeSchema.safeParse(spaced)
      expect(parsedFromSpaced.success).toBe(true)
      if (parsedFromSpaced.success) {
        expect(parsedFromSpaced.data).toBe(pafId) // Stored form is canonical unspaced string
      }

      const parsedFromRaw = PafCodeSchema.safeParse(pafId)
      expect(parsedFromRaw.success).toBe(true)
      if (parsedFromRaw.success) {
        expect(parsedFromRaw.data).toBe(pafId)
      }
    })
  })

  describe('4d. Allocation & Collision Retry Path', () => {
    const repo = new PrismaPafFamilyRepository()

    it('fails loud with PAF_ID_AREA_REQUIRED when area code is missing or unresolvable (BR-21)', async () => {
      const res1 = await repo.allocatePafId('')
      expect(res1.isFailure).toBe(true)
      expect(res1.error).toBe('PAF_ID_AREA_REQUIRED')

      const res2 = await repo.allocatePafId('   ')
      expect(res2.isFailure).toBe(true)
      expect(res2.error).toBe('PAF_ID_AREA_REQUIRED')
    })

    it('retries upon collision and succeeds on subsequent attempt', async () => {
      vi.mocked(db.paf_family.findUnique)
        .mockResolvedValueOnce({ paf_id: 'COLLISION_EXISTS' } as any) // Attempt 1 collides
        .mockResolvedValueOnce(null) // Attempt 2 succeeds

      const res = await repo.allocatePafId('4101')
      expect(res.isSuccess).toBe(true)
      if (res.isSuccess) {
        expect(res.value).toMatch(/^\d{16}$/)
        expect(res.value.startsWith('4101')).toBe(true)
        expect(PafId.validate(res.value)).toBe(true)
      }
      expect(db.paf_family.findUnique).toHaveBeenCalledTimes(2)
    })

    it('fails loud when max collision retry attempts are exhausted', async () => {
      vi.mocked(db.paf_family.findUnique).mockResolvedValue({ paf_id: 'ALREADY_EXISTS' } as any)

      const res = await repo.allocatePafId('4101')
      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('PAF_ID_ALLOCATION_COLLISION_EXHAUSTED: Failed after 5 attempts')
    })

    it('retries create() with a re-allocated paf_id when paf_family_pkey collision occurs', async () => {
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({ area_cd: 4101, proj_cd: 'PROJ-1' } as any)
      vi.mocked(db.paf_family.findUnique).mockResolvedValue(null)

      // First create attempt collides on paf_family_pkey; second attempt succeeds
      vi.mocked(db.paf_family.create)
        .mockRejectedValueOnce(new Error('Key (paf_id)=(4101847293051647) already exists. paf_family_pkey'))
        .mockResolvedValueOnce({ paf_id: '4101847293051654' } as any)

      vi.mocked(db.$queryRaw)
        .mockResolvedValueOnce([{ paf_id: '4101847293051654', family_head_name: 'Test Head' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])

      const res = await repo.create({
        paf_id: '4101847293051647',
        proposal_id: '123e4567-e89b-42d3-a456-426614174000',
        proj_cd: 'PROJ-1',
        family_head_name: 'Test Head',
        pan_hash: 'hash-123',
        pan_last4: '1234',
        pan_verified: false,
        category: 'LANDOWNER',
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
        socioeconomic: {},
        census_state: 'INTAKE',
        source: 'FIELD_APP',
        entry_by: 'officer-1',
        entry_ts: BigInt(Date.now()),
      })

      expect(res.isSuccess).toBe(true)
      expect(db.paf_family.create).toHaveBeenCalledTimes(2)
    })
  })

  describe('4e. String-Type Invariant & Static Grep Invariant', () => {
    it('guarantees paf_id is typed strictly as string across layers', () => {
      const pafId = PafId.generate('4101')
      expect(typeof pafId).toBe('string')
      expect(typeof PafId.areaOf(pafId)).toBe('string')
      expect(typeof PafCardFormatter.formatDisplay(pafId)).toBe('string')

      const parsed = PafCodeSchema.safeParse(pafId)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(typeof parsed.data).toBe('string')
      }
    })

    it('grep-asserts that no Number() or parseInt() touches paf_id in src/', () => {
      const srcDir = path.resolve(process.cwd(), 'src')

      function scanDir(dir: string): string[] {
        const results: string[] = []
        const list = fs.readdirSync(dir)
        for (const item of list) {
          const fullPath = path.join(dir, item)
          const stat = fs.statSync(fullPath)
          if (stat.isDirectory()) {
            results.push(...scanDir(fullPath))
          } else if (/\.(ts|tsx)$/.test(item)) {
            const content = fs.readFileSync(fullPath, 'utf-8')
            const lines = content.split('\n')
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i]
              // Check for parseInt(paf_id or Number(paf_id
              if (/parseInt\s*\(\s*(\w*\.?paf_?id)/i.test(line) || /Number\s*\(\s*(\w*\.?paf_?id)/i.test(line)) {
                results.push(`${fullPath}:${i + 1}: ${line.trim()}`)
              }
            }
          }
        }
        return results
      }

      const violations = scanDir(srcDir)
      expect(violations).toEqual([])
    }, 30000)
  })

  describe('4f. API Schema & Validation Contracts', () => {
    it('accepts valid 16-digit code and returns stripped canonical form', () => {
      const code = PafId.generate('4101')
      const result = PafCodeSchema.safeParse(code)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data).toBe(code)
      }
    })

    it('rejects transcription/checksum errors with validation.paf_code_checksum', () => {
      const code = PafId.generate('4101')
      const last = Number(code[15])
      const corrupted = code.slice(0, 15) + String((last + 1) % 10)

      const result = PafCodeSchema.safeParse(corrupted)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('validation.paf_code_checksum')
      }
    })

    it('rejects legacy hex format with validation.paf_code_unsupported_format', () => {
      const legacyHex = 'D763-4101-E9FD-ADC9'
      const result = PafCodeSchema.safeParse(legacyHex)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('validation.paf_code_unsupported_format')
      }
    })

    it('rejects legacy slash format with validation.paf_code_unsupported_format', () => {
      const legacySlash = 'PAF/ECL/0001'
      const result = PafCodeSchema.safeParse(legacySlash)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('validation.paf_code_unsupported_format')
      }
    })
  })
})
