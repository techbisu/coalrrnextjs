/**
 * tests/unit/shared/plot.utils.test.ts
 *
 * Comprehensive unit tests for Cadastral Formatting Utilities:
 * - Plot Numbers (LR / RS / CS, Hal / Sabik, composite LGD stripping, Bata numbers)
 * - Khatian Numbers (LR Kh / RS Kh, clean extraction, Bata / slash formatting)
 * - Mouza & J.L. No. formatting & resolution
 * - Composite reference tags
 */
import { describe, it, expect } from 'vitest';
import {
  getDisplayPlotNo,
  formatPlotHumanReadable,
  extractCleanPlotNumber,
  formatKhatianHumanReadable,
  extractCleanKhatianNumber,
  formatMouzaWithJl,
  formatMouzaDisplay,
  formatPlotKhRef,
  generateKhatianId,
  resolveCompositePlotId,
} from '@/shared/utils/plot.utils';

describe('Cadastral Utilities — Plot Number Formatting', () => {
  it('formats standard LR and RS plot numbers', () => {
    expect(formatPlotHumanReadable({ plotNumber: '101', plotTy: '1' })).toBe('LR 101');
    expect(formatPlotHumanReadable({ plotNumber: '42', plotTy: '2' })).toBe('RS 42');
    expect(formatPlotHumanReadable({ plotNumber: '15', plotTy: '3' })).toBe('CS 15');
  });

  it('handles bata / fractional plot numbers without duplication', () => {
    expect(formatPlotHumanReadable({ plotNumber: '101', bataNo: '2', plotTy: 'LR' })).toBe('LR 101/2');
    expect(formatPlotHumanReadable({ plotNumber: '101/2', bataNo: '2', plotTy: 'LR' })).toBe('LR 101/2');
  });

  it('strips composite state and mouza LGD codes', () => {
    // 2 state + 7 mouza + 1 type + 101
    expect(getDisplayPlotNo('1928190521101')).toBe('LR 101');
    // Leading zeros stripped
    expect(getDisplayPlotNo('00102')).toBe('102');
  });

  it('extractCleanPlotNumber extracts only the pure plot number', () => {
    expect(extractCleanPlotNumber('LR 101/2')).toBe('101/2');
    expect(extractCleanPlotNumber('RS 45')).toBe('45');
    expect(extractCleanPlotNumber('00102')).toBe('102');
  });
});

describe('Cadastral Utilities — Khatian Number Formatting', () => {
  it('formats standard khatian numbers with prefix', () => {
    expect(formatKhatianHumanReadable({ khatianNo: '102', khatianType: '1' })).toBe('LR Kh: 102');
    expect(formatKhatianHumanReadable({ khatianNo: '345', khatianType: '2' })).toBe('RS Kh: 345');
  });

  it('formats khatian numbers without prefix when requested', () => {
    expect(formatKhatianHumanReadable({ khatianNo: '102', khatianType: '1', includePrefix: false })).toBe('LR 102');
  });

  it('converts underscore to slash for bata khatians and strips prefixes', () => {
    expect(formatKhatianHumanReadable({ khatianNo: '345_2', khatianType: 'LR' })).toBe('LR Kh: 345/2');
    expect(formatKhatianHumanReadable({ khatianNo: 'Kh-102' })).toBe('LR Kh: 102');
  });

  it('extractCleanKhatianNumber returns clean number string', () => {
    expect(extractCleanKhatianNumber('Kh-102')).toBe('102');
    expect(extractCleanKhatianNumber('345_2')).toBe('345/2');
    expect(extractCleanKhatianNumber('LR 102')).toBe('102');
  });

  it('generates canonical khatian_id', () => {
    const id = generateKhatianId({ mouzaLgd: '2819052', khatianType: '1', khatianNo: '102/1' });
    expect(id).toBe('28190521102_1');
  });
});

describe('Cadastral Utilities — Mouza and J.L. Formatting & Resolution', () => {
  it('formats mouza name with J.L. number', () => {
    expect(formatMouzaWithJl('Raniganj', '42')).toBe('Raniganj (J.L. No. 42)');
    expect(formatMouzaWithJl('Madhaipur', 15)).toBe('Madhaipur (J.L. No. 15)');
    expect(formatMouzaWithJl('Raniganj', null)).toBe('Raniganj');
    expect(formatMouzaWithJl(null, '42')).toBe('J.L. No. 42');
    expect(formatMouzaWithJl(null, null)).toBe('—');
  });

  it('formatMouzaDisplay resolves from lookup map when only LGD is provided', () => {
    const mouzaMap = {
      '2819052': { name: 'Raniganj', jl_no: '42' },
      '2819053': { name: 'Madhaipur', jl_no: '15' },
    };

    expect(formatMouzaDisplay({ mouzaLgd: '2819052', mouzaMap })).toBe('Raniganj (J.L. No. 42)');
    expect(formatMouzaDisplay({ mouzaName: 'Raniganj', jlNo: '42' })).toBe('Raniganj (J.L. No. 42)');
    // Fallback if not in map
    expect(formatMouzaDisplay({ mouzaLgd: '9999999' })).toBe('Mouza (LGD: 9999999)');
    expect(formatMouzaDisplay({})).toBe('—');
  });

  it('formatPlotKhRef produces unified composite reference badge', () => {
    expect(
      formatPlotKhRef({
        plotNo: '101',
        plotTy: '1',
        khatianNo: '102',
        mouzaName: 'Raniganj',
        jlNo: '42',
      })
    ).toBe('LR 101 (LR Kh: 102) · Raniganj (J.L. No. 42)');
  });
});
