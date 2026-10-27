import { describe, it, expect, vi } from 'vitest'
import {
  extractCleanPlotNumber,
  resolveCompositePlotId,
  getPlotTypeCode,
  getPlotTypeLabel,
} from '@/shared/utils/plot.utils'
import { PrismaKhatianRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianRepository'

describe('Plot and Khatian Formulations', () => {
  describe('Plot Type Code mapping', () => {
    it('maps LR/1 to "1", RS/2 to "2", CS/3 to "3"', () => {
      expect(getPlotTypeCode('1')).toBe('1')
      expect(getPlotTypeCode('LR')).toBe('1')
      expect(getPlotTypeCode('lr')).toBe('1')
      expect(getPlotTypeCode('2')).toBe('2')
      expect(getPlotTypeCode('RS')).toBe('2')
      expect(getPlotTypeCode('3')).toBe('3')
      expect(getPlotTypeCode('CS')).toBe('3')
      expect(getPlotTypeCode(null)).toBe('1')
      expect(getPlotTypeCode(undefined)).toBe('1')
    })

    it('maps type codes to correct display labels', () => {
      expect(getPlotTypeLabel('1')).toBe('LR')
      expect(getPlotTypeLabel('2')).toBe('RS')
      expect(getPlotTypeLabel('3')).toBe('CS')
    })
  })

  describe('extractCleanPlotNumber', () => {
    it('strips 13-digit composite plot number to pure plot number', () => {
      // 19 (state) + 2819052 (mouza) + 1 (type) + 101 (plot)
      expect(extractCleanPlotNumber('1928190521101', '19', '2819052', '1')).toBe('101')
      expect(extractCleanPlotNumber('1928190521102', '19', '2819052', '1')).toBe('102')
    })

    it('auto-detects and extracts pure plot from composite without explicit lgd params', () => {
      expect(extractCleanPlotNumber('1928190521101')).toBe('101')
      expect(extractCleanPlotNumber('1928190521102')).toBe('102')
    })

    it('preserves clean numeric plot if already pure', () => {
      expect(extractCleanPlotNumber('101')).toBe('101')
      expect(extractCleanPlotNumber('102')).toBe('102')
      expect(extractCleanPlotNumber('45/1')).toBe('45/1')
    })

    it('strips text tags like LR 101', () => {
      expect(extractCleanPlotNumber('LR 101')).toBe('101')
      expect(extractCleanPlotNumber('RS 205')).toBe('205')
    })
  })

  describe('resolveCompositePlotId', () => {
    it('returns exact BigInt composite from 13-digit composite string', () => {
      expect(resolveCompositePlotId({ rawPlotNo: '1928190521101' })).toBe(BigInt('1928190521101'))
      expect(resolveCompositePlotId({ rawPlotNo: '1928190521102' })).toBe(BigInt('1928190521102'))
    })

    it('generates composite BigInt from clean plot and mouzaLgd', () => {
      const id = resolveCompositePlotId({
        rawPlotNo: '101',
        stateLgd: '19',
        mouzaLgd: '2819052',
        plotTy: '1',
      })
      expect(id).toBe(BigInt('1928190521101'))
    })
  })

  describe('PrismaKhatianRepository khatian_id formulation', () => {
    it('generates khatian_id = mouzaLgd + khatianType + cleanNo', async () => {
      const repo = new PrismaKhatianRepository()
      const mockCreate = vi.fn().mockImplementation(({ data }) => Promise.resolve(data))
      const mockFindFirst = vi.fn().mockResolvedValue(null)
      const mockTx: any = {
        khatian: {
          findFirst: mockFindFirst,
          create: mockCreate,
        },
      }

      const created = await repo.getOrCreate({
        mouzaLgd: BigInt('2819052'),
        khatianNo: '87',
        khatianType: '1',
        actor: 'test-agent',
      }, mockTx)

      expect(mockCreate).toHaveBeenCalledTimes(1)
      expect(created.khatian_id).toBe('2819052187')
      expect(created.khatian_no).toBe('87')
      expect(created.khatian_type).toBe('1')
      expect(created.mouza_lgd).toBe(BigInt('2819052'))
    })

    it('normalizes khatianType from "LR" to "1"', async () => {
      const repo = new PrismaKhatianRepository()
      const mockCreate = vi.fn().mockImplementation(({ data }) => Promise.resolve(data))
      const mockFindFirst = vi.fn().mockResolvedValue(null)
      const mockTx: any = {
        khatian: {
          findFirst: mockFindFirst,
          create: mockCreate,
        },
      }

      const created = await repo.getOrCreate({
        mouzaLgd: BigInt('2819052'),
        khatianNo: '87',
        khatianType: 'LR',
      }, mockTx)

      expect(created.khatian_id).toBe('2819052187')
      expect(created.khatian_type).toBe('1')
    })
  })
})
