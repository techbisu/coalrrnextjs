import { describe, it, expect, vi } from 'vitest'
import {
  extractCleanPlotNumber,
  resolveCompositePlotId,
  getPlotTypeCode,
  getPlotTypeLabel,
  getDisplayPlotNo,
  generateKhatianId,
  LAND_RECORD_TYPES,
  formatPlotHumanReadable,
  extractCleanKhatianNumber,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
import { PrismaKhatianRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianRepository'

describe('Plot and Khatian Formulations', () => {
  describe('LAND_RECORD_TYPES', () => {
    it('defines LR, RS, and CS with single-digit integer codes', () => {
      expect(LAND_RECORD_TYPES).toHaveLength(3)
      expect(LAND_RECORD_TYPES[0]).toEqual({ code: '1', label: 'LR', description: 'Land Reforms (Hal / Current)' })
      expect(LAND_RECORD_TYPES[1]).toEqual({ code: '2', label: 'RS', description: 'Revisional Settlement (Sabik)' })
      expect(LAND_RECORD_TYPES[2]).toEqual({ code: '3', label: 'CS', description: 'Cadastral Survey' })
    })
  })

  describe('generateKhatianId', () => {
    it('replaces "/" with "_" in khatian_id while preserving mouza and type code', () => {
      expect(generateKhatianId({
        mouzaLgd: '2819052',
        khatianType: '1',
        khatianNo: '345/2',
      })).toBe('28190521345_2')
    })

    it('handles textual khatianType (e.g. "RS") and normalizes to code "2"', () => {
      expect(generateKhatianId({
        mouzaLgd: '2819052',
        khatianType: 'RS',
        khatianNo: '12',
      })).toBe('2819052212')
    })

    it('handles multiple "/" slashes in khatianNo with BigInt mouzaLgd', () => {
      expect(generateKhatianId({
        mouzaLgd: BigInt('2819052'),
        khatianType: '3',
        khatianNo: '10/5/A',
      })).toBe('2819052310_5_A')
    })
  })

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
      // 8-digit mouza LGD (19 + 30501108 + 1 + 201)
      expect(extractCleanPlotNumber('19305011081201')).toBe('201')
      expect(extractCleanPlotNumber('19305011081202')).toBe('202')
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

    it('sanitizes "/" to "_" in khatian_id while preserving human-readable khatian_no', async () => {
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
        khatianNo: '345/2',
        khatianType: '1',
      }, mockTx)

      expect(created.khatian_id).toBe('28190521345_2')
      expect(created.khatian_no).toBe('345/2')
      expect(created.khatian_type).toBe('1')
    })
  })

  describe('formatPlotHumanReadable', () => {
    it('formats 8-digit mouza LGD composite correctly via getDisplayPlotNo', () => {
      expect(getDisplayPlotNo('19305011081201')).toBe('LR 201')
      expect(getDisplayPlotNo('19305011081101')).toBe('LR 101')
      expect(getDisplayPlotNo('193050110812061')).toBe('LR 2061')
    })
    it('formats composite plot number with tenancy type and bata', () => {
      expect(formatPlotHumanReadable({
        plotTy: '1',
        fallbackPlotNo: '1928190521101',
        bataNo: '2',
      })).toBe('LR 101/2')

      // 8-digit mouza LGD (19 + 30501108 + 1 + 201)
      expect(formatPlotHumanReadable({
        plotTy: '1',
        fallbackPlotNo: '19305011081201',
      })).toBe('LR 201')
    })

    it('formats pure numeric plot and tenancy code correctly', () => {
      expect(formatPlotHumanReadable({
        plotTy: 'RS',
        fallbackPlotNo: '45',
      })).toBe('RS 45')
    })

    it('handles bata in clean plot number without duplicate slash', () => {
      expect(formatPlotHumanReadable({
        plotTy: '3',
        fallbackPlotNo: '101/5',
        bataNo: '5',
      })).toBe('CS 101/5')
    })

    it('returns fallback dash if input is empty', () => {
      expect(formatPlotHumanReadable({
        plotTy: '1',
        fallbackPlotNo: '',
      })).toBe('—')
    })
  })

  describe('extractCleanKhatianNumber & formatKhatianHumanReadable', () => {
    it('extracts clean khatian from composite khatian_id', () => {
      expect(extractCleanKhatianNumber('28190521345_2', '2819052', '1')).toBe('345/2')
      expect(extractCleanKhatianNumber('28190521102', '2819052', '1')).toBe('102')
    })

    it('strips Kh- and Khatian prefixes', () => {
      expect(extractCleanKhatianNumber('Kh-102')).toBe('102')
      expect(extractCleanKhatianNumber('Khatian: 45/1')).toBe('45/1')
    })

    it('formats khatian with human readable type and prefix', () => {
      expect(formatKhatianHumanReadable({
        khatianNo: '28190521345_2',
        khatianType: '1',
        mouzaLgd: '2819052',
      })).toBe('LR Kh: 345/2')

      expect(formatKhatianHumanReadable({
        khatianNo: '102',
        khatianType: '2',
      })).toBe('RS Kh: 102')

      expect(formatKhatianHumanReadable({
        khatianNo: '55',
        khatianType: 'CS',
        includePrefix: false,
      })).toBe('CS 55')
    })
  })

  describe('formatMouzaWithJl', () => {
    it('formats mouza name with JL number', () => {
      expect(formatMouzaWithJl('Raniganj', '42')).toBe('Raniganj (J.L. No. 42)')
      expect(formatMouzaWithJl('Kajora', 15)).toBe('Kajora (J.L. No. 15)')
    })

    it('handles missing JL number or missing mouza gracefully', () => {
      expect(formatMouzaWithJl('Raniganj', null)).toBe('Raniganj')
      expect(formatMouzaWithJl(null, '42')).toBe('J.L. No. 42')
      expect(formatMouzaWithJl('', null)).toBe('—')
    })
  })
})
