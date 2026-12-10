import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Hoisted mocks for Prisma db, authorization, rate limiter, and DI container
const mocks = vi.hoisted(() => ({
  areaFindUnique: vi.fn(),
  projectFindMany: vi.fn(),
  projectFindFirst: vi.fn(),
  projectCount: vi.fn(),
  entitySequenceFindUnique: vi.fn(),
  txExecuteRaw: vi.fn(),
  txQueryRaw: vi.fn(),
  txAreaFindUnique: vi.fn(),
  txProjectFindMany: vi.fn(),
  authorizeApi: vi.fn(),
  rateLimitCheck: vi.fn(),
  previewProjectCodes: vi.fn(),
  createProjectExecute: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    area: { findUnique: mocks.areaFindUnique },
    project: {
      findMany: mocks.projectFindMany,
      findFirst: mocks.projectFindFirst,
      count: mocks.projectCount,
    },
    entity_sequence: { findUnique: mocks.entitySequenceFindUnique },
    $transaction: async (cb: any) => cb({
      $executeRaw: mocks.txExecuteRaw,
      $queryRaw: mocks.txQueryRaw,
      area: { findUnique: mocks.txAreaFindUnique },
      project: { findMany: mocks.txProjectFindMany },
    }),
  },
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: mocks.authorizeApi,
}))

vi.mock('@/infrastructure/security', () => ({
  enterpriseRateLimiter: { check: mocks.rateLimitCheck },
  getClientIdentifier: () => '127.0.0.1',
}))

vi.mock('@/infrastructure/di/Container', () => ({
  projectRepository: {
    previewProjectCodes: mocks.previewProjectCodes,
  },
  createProjectUseCase: {
    execute: mocks.createProjectExecute,
  },
  getProjectDashboardUseCase: {
    execute: vi.fn(),
  },
}))

import { PrismaProjectRepository, extractMaxProjectSerial } from '@/infrastructure/persistence/repositories/PrismaProjectRepository'
import { DuplicateProjectException } from '@/domain/entities/project'
import { POST as generateRefPost } from '@/app/api/projects/generate-ref/route'
import { POST as projectsPost } from '@/app/api/projects/route'
import { Fail } from '@/core'

describe('M1 Project Reference Code Generation & Conflict Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.rateLimitCheck.mockReturnValue({ allowed: true, remaining: 99, resetAt: Date.now() + 60000 })
    mocks.authorizeApi.mockResolvedValue({ success: true, user: { id: 'usr-1' } })
  })

  describe('extractMaxProjectSerial', () => {
    it('extracts maximum trailing serial across projCd and eclProjCd', () => {
      const max = extractMaxProjectSerial(
        [
          { projCd: '19410141030001', eclProjCd: 'ECL/4101/4103/0001' },
          { projCd: '19410141030003', eclProjCd: 'ECL/4101/4103/0003' },
        ],
        '1941014103',
        ['ECL/4101/4103/']
      )
      expect(max).toBe(3)
    })

    it('matches eclProjCd even when state_lgd changed on projCd', () => {
      const max = extractMaxProjectSerial(
        [{ projCd: '20435143510004', eclProjCd: 'ECL/KNSTA/4351/0004' }],
        '1943514351',
        ['ECL/KNSTA/4351/', 'ECL/4351/4351/']
      )
      expect(max).toBe(4)
    })
  })

  describe('PrismaProjectRepository.previewProjectCodes (non-mutating)', () => {
    it('returns 0002 when 0001 already exists in master.project and no sequence row exists', async () => {
      mocks.areaFindUnique.mockResolvedValueOnce({ area_cd: '4101', short_nm: null, state_lgd: BigInt(19) })
      mocks.projectFindMany.mockResolvedValueOnce([
        { projCd: '19410141030001', eclProjCd: 'ECL/4101/4103/0001' },
      ])
      mocks.entitySequenceFindUnique.mockResolvedValueOnce(null)

      const repo = new PrismaProjectRepository({
        runInTransaction: vi.fn(),
      })

      const preview = await repo.previewProjectCodes('4101', '4103')

      expect(preview).toEqual({
        proj_cd: '19410141030002',
        ecl_proj_cd: 'ECL/4101/4103/0002',
        state_lgd: 19,
        serial: '0002',
      })
      expect(mocks.txQueryRaw).not.toHaveBeenCalled()
      expect(mocks.txExecuteRaw).not.toHaveBeenCalled()
    })

    it('returns 0004 when 0001 and 0003 exist (deletion gap) and respects area short_nm', async () => {
      mocks.areaFindUnique.mockResolvedValueOnce({ area_cd: '4351', short_nm: 'KNSTA', state_lgd: BigInt(19) })
      mocks.projectFindMany.mockResolvedValueOnce([
        { projCd: '19435143510001', eclProjCd: 'ECL/KNSTA/4351/0001' },
        { projCd: '19435143510003', eclProjCd: 'ECL/KNSTA/4351/0003' },
      ])
      mocks.entitySequenceFindUnique.mockResolvedValueOnce({ last_seq: BigInt(2) })

      const repo = new PrismaProjectRepository({ runInTransaction: vi.fn() })
      const preview = await repo.previewProjectCodes('4351', '4351')

      expect(preview).toEqual({
        proj_cd: '19435143510004',
        ecl_proj_cd: 'ECL/KNSTA/4351/0004',
        state_lgd: 19,
        serial: '0004',
      })
    })

    it('returns last_seq + 1 when entity_sequence is ahead of existing rows', async () => {
      mocks.areaFindUnique.mockResolvedValueOnce({ area_cd: '4101', short_nm: null, state_lgd: BigInt(19) })
      mocks.projectFindMany.mockResolvedValueOnce([
        { projCd: '19410141030001', eclProjCd: 'ECL/4101/4103/0001' },
      ])
      mocks.entitySequenceFindUnique.mockResolvedValueOnce({ last_seq: BigInt(5) })

      const repo = new PrismaProjectRepository({ runInTransaction: vi.fn() })
      const preview = await repo.previewProjectCodes('4101', '4103')

      expect(preview.serial).toBe('0006')
      expect(preview.ecl_proj_cd).toBe('ECL/4101/4103/0006')
    })
  })

  describe('PrismaProjectRepository.generateProjectCodes (atomic allocation)', () => {
    it('acquires pg_advisory_xact_lock and atomically advances master.entity_sequence past MAX(existing)', async () => {
      mocks.txExecuteRaw.mockResolvedValueOnce(1)
      mocks.txAreaFindUnique.mockResolvedValueOnce({ area_cd: '4101', short_nm: null, state_lgd: BigInt(19) })
      mocks.txProjectFindMany.mockResolvedValueOnce([
        { projCd: '19410141030001', eclProjCd: 'ECL/4101/4103/0001' },
      ])
      mocks.txQueryRaw.mockResolvedValueOnce([{ last_seq: BigInt(2) }])

      const txManager = {
        runInTransaction: vi.fn(async (cb: any) =>
          cb({
            $executeRaw: mocks.txExecuteRaw,
            $queryRaw: mocks.txQueryRaw,
            area: { findUnique: mocks.txAreaFindUnique },
            project: { findMany: mocks.txProjectFindMany },
          })
        ),
      }

      const repo = new PrismaProjectRepository(txManager)
      const allocated = await repo.generateProjectCodes('4101', '4103')

      expect(txManager.runInTransaction).toHaveBeenCalledTimes(1)
      expect(mocks.txExecuteRaw).toHaveBeenCalledTimes(1)
      expect(mocks.txQueryRaw).toHaveBeenCalledTimes(1)
      expect(allocated).toEqual({
        proj_cd: '19410141030002',
        ecl_proj_cd: 'ECL/4101/4103/0002',
        state_lgd: 19,
        serial: '0002',
      })
    })
  })

  describe('POST /api/projects/generate-ref', () => {
    it('returns 400 when required fields are missing', async () => {
      const req = new NextRequest('http://localhost/api/projects/generate-ref', {
        method: 'POST',
        body: JSON.stringify({ area_cd: '4101' }),
      })
      const res = await generateRefPost(req)
      expect(res.status).toBe(400)
    })

    it('returns non-mutating preview codes when authorized', async () => {
      mocks.previewProjectCodes.mockResolvedValueOnce({
        proj_cd: '19410141030002',
        ecl_proj_cd: 'ECL/4101/4103/0002',
        state_lgd: 19,
        serial: '0002',
      })

      const req = new NextRequest('http://localhost/api/projects/generate-ref', {
        method: 'POST',
        body: JSON.stringify({ area_cd: '4101', mine_cd: '4103', state_lgd: '19' }),
      })
      const res = await generateRefPost(req)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(mocks.previewProjectCodes).toHaveBeenCalledWith('4101', '4103', '19')
      expect(json.ecl_proj_cd).toBe('ECL/4101/4103/0002')
      expect(json.proj_cd).toBe('19410141030002')
    })
  })

  describe('POST /api/projects conflict mapping', () => {
    it('returns 409 Conflict when CreateProjectUseCase returns DuplicateProjectException', async () => {
      mocks.createProjectExecute.mockResolvedValueOnce(
        Fail(new DuplicateProjectException("Project with code '19410141030001' already exists"))
      )

      const req = new NextRequest('http://localhost/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          proj_nm: 'Bankola Duplicate',
          area_cd: '4101',
          mine_cd: '4103',
          proj_cd: '19410141030001',
        }),
      })

      const res = await projectsPost(req)
      const json = await res.json()

      expect(res.status).toBe(409)
      expect(json.code).toBe('DUPLICATE_PROJECT_CODE')
      expect(json.error).toContain('already exists')
    })

    it('returns 409 Conflict when a P2002 unique violation escapes to the route handler', async () => {
      mocks.createProjectExecute.mockRejectedValueOnce({ code: 'P2002' })

      const req = new NextRequest('http://localhost/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          proj_nm: 'Bankola Concurrent',
          area_cd: '4101',
          mine_cd: '4103',
        }),
      })

      const res = await projectsPost(req)
      expect(res.status).toBe(409)
    })
  })
})
