import { proposalConfig } from '@/core/config/proposal.config';

export function generatePlotNo({
  stateLgd,
  mouzaLgd,
  plotTy,
  plotNumber,
  bataNo
}: {
  stateLgd: string | number | bigint;
  mouzaLgd: string | number | bigint;
  plotTy: string;
  plotNumber: string;
  bataNo?: string | null;
}): string {
  const safeStateLgd = stateLgd?.toString() || '';
  const safeMouzaLgd = mouzaLgd?.toString() || '';
  const safePlotTy = plotTy?.toString() || '';
  const safePlotNumber = plotNumber?.toString() || '';
  const safeBataNo = bataNo?.toString() || '';
  
  return `${safeStateLgd}${safeMouzaLgd}${safePlotTy}${safePlotNumber}${safeBataNo}`.trim();
}

/**
 * Extracts and displays plot numbers with LR / RS / CS type tags.
 * Strips state_lgd (slgd), mouza_lgd (mlgd), and leading zeros while keeping LR/RS/CS tags.
 * Handles both string/primitive inputs and plot objects.
 */
export function getDisplayPlotNo(
  plotNo: any,
  stateLgd?: string | number | bigint | null,
  mouzaLgd?: string | number | bigint | null,
  plotTy?: string | null
): string {
  if (!plotNo) return '—';

  // Handle object passed as first argument
  if (typeof plotNo === 'object' && plotNo !== null) {
    const rawNo = plotNo.plot_no || plotNo.plot_number || plotNo.display_plot_no || '';
    const sLgd = stateLgd ?? plotNo.state_lgd ?? plotNo.district_lgd;
    const mLgd = mouzaLgd ?? plotNo.mouza_lgd;
    const pTy = plotTy ?? plotNo.plot_ty ?? plotNo.land_type;
    return getDisplayPlotNo(rawNo, sLgd, mLgd, pTy);
  }

  let str = String(plotNo).trim();

  // Strip LGD prefixes if provided
  const sLgd = stateLgd ? String(stateLgd) : '';
  const mLgd = mouzaLgd ? String(mouzaLgd) : '';

  if (sLgd && mLgd && str.startsWith(`${sLgd}${mLgd}`)) {
    str = str.slice(`${sLgd}${mLgd}`.length);
  } else if (mLgd && str.startsWith(mLgd)) {
    str = str.slice(mLgd.length);
  } else if (sLgd && str.startsWith(sLgd)) {
    str = str.slice(sLgd.length);
  }

  // Handle explicit plotTy parameter
  if (plotTy) {
    const typeLabel = plotTy === '1' || plotTy === 'LR' ? 'LR' : plotTy === '2' || plotTy === 'RS' ? 'RS' : plotTy === '3' || plotTy === 'CS' ? 'CS' : plotTy;
    const cleanNum = str.replace(/^(LR|RS|CS|1|2|3)\s*/i, '').replace(/^0+/, '');
    return `${typeLabel} ${cleanNum}`;
  }

  // Auto-detect composite plot numbers when length >= 10 (e.g. 192802004113: 2 state + 7 mouza + 1 type + plot)
  if (/^\d{10,}$/.test(str)) {
    if (str.length >= 11) {
      const typeCode = str[9]; // 10th char (0-indexed 9)
      const typeLabel = typeCode === '1' ? 'LR' : typeCode === '2' ? 'RS' : typeCode === '3' ? 'CS' : 'LR';
      const plotPart = str.slice(10).replace(/^0+/, '');
      if (plotPart) {
        return `${typeLabel} ${plotPart}`;
      }
    } else if (str.length === 10) {
      const typeCode = str[8];
      const typeLabel = typeCode === '1' ? 'LR' : typeCode === '2' ? 'RS' : typeCode === '3' ? 'CS' : 'LR';
      const plotPart = str.slice(9).replace(/^0+/, '');
      if (plotPart) {
        return `${typeLabel} ${plotPart}`;
      }
    }
  }

  // Handle string starting with LR, RS, or CS
  const typeMatch = str.match(/^(LR|RS|CS)[\s_\-]*0*(\d+.*)$/i);
  if (typeMatch) {
    return `${typeMatch[1].toUpperCase()} ${typeMatch[2]}`;
  }

  // Handle delimiter separators like "19_101_LR_45" or "19-101-1-45"
  if (str.includes('_')) {
    const parts = str.split('_');
    str = parts.slice(-2).join(' ');
  } else if (str.includes('-')) {
    const parts = str.split('-');
    str = parts.slice(-2).join(' ');
  }

  // Handle embedded plot_ty code (1=LR, 2=RS, 3=CS) for short codes (e.g. 113 -> LR 13)
  if (/^[123]\d{1,5}$/.test(str)) {
    const typeCode = str[0];
    const typeLabel = typeCode === '1' ? 'LR' : typeCode === '2' ? 'RS' : 'CS';
    const numPart = str.slice(1).replace(/^0+/, '');
    return `${typeLabel} ${numPart}`;
  }

  // Strip leading zeros if numeric
  if (/^0+\d+/.test(str)) {
    str = str.replace(/^0+/, '');
  }

  return str || String(plotNo);
}

/**
 * Returns canonical single-digit database code for plot/khatian type:
 * '1' = LR, '2' = RS, '3' = CS
 */
export function getPlotTypeCode(typeVal: string | number | null | undefined): string {
  if (!typeVal) return '1'; // Default to LR (West Bengal Hal)
  const val = String(typeVal).trim().toUpperCase();
  if (val === '1' || val === 'LR') return '1';
  if (val === '2' || val === 'RS') return '2';
  if (val === '3' || val === 'CS') return '3';
  return val.slice(0, 4);
}

/**
 * Returns human-readable label for plot/khatian type:
 * '1' -> 'LR', '2' -> 'RS', '3' -> 'CS'
 */
export function getPlotTypeLabel(typeVal: string | number | null | undefined): string {
  if (!typeVal) return 'LR';
  const val = String(typeVal).trim().toUpperCase();
  if (val === '1' || val === 'LR') return 'LR';
  if (val === '2' || val === 'RS') return 'RS';
  if (val === '3' || val === 'CS') return 'CS';
  return val;
}

/**
 * Automatically extracts the plot/khatian type code and display label from any plot item or string.
 */
export function extractPlotType(plotItem: any): { code: string; label: string } {
  if (!plotItem) return { code: '1', label: 'LR' };
  
  if (typeof plotItem === 'object') {
    const directTy = plotItem.plot_ty || plotItem.khatian_type || plotItem.land_type;
    if (directTy) {
      const code = getPlotTypeCode(directTy);
      return { code, label: getPlotTypeLabel(code) };
    }
    const rawNo = plotItem.plot_no || plotItem.plot_number || '';
    const display = getDisplayPlotNo(rawNo, plotItem.state_lgd, plotItem.mouza_lgd);
    if (display.startsWith('LR')) return { code: '1', label: 'LR' };
    if (display.startsWith('RS')) return { code: '2', label: 'RS' };
    if (display.startsWith('CS')) return { code: '3', label: 'CS' };
  } else if (typeof plotItem === 'string') {
    const display = getDisplayPlotNo(plotItem);
    if (display.startsWith('LR')) return { code: '1', label: 'LR' };
    if (display.startsWith('RS')) return { code: '2', label: 'RS' };
    if (display.startsWith('CS')) return { code: '3', label: 'CS' };
  }

  return { code: '1', label: 'LR' };
}

/**
 * Generates a human-readable format for the plot number (e.g., "LR 42/12").
 * Falls back to the raw plot_no if components are missing.
 */
export function formatPlotHumanReadable({
  plotTy,
  plotNumber,
  bataNo,
  fallbackPlotNo,
  stateLgd,
  mouzaLgd
}: {
  plotTy?: string | null;
  plotNumber?: string | null;
  bataNo?: string | null;
  fallbackPlotNo: string;
  stateLgd?: string | number | bigint | null;
  mouzaLgd?: string | number | bigint | null;
}): string {
  if (plotTy && plotNumber) {
    const typeStr = plotTy === '1' ? 'LR' : plotTy === '2' ? 'RS' : plotTy === '3' ? 'CS' : plotTy;
    return `${typeStr} ${plotNumber}${bataNo ? '/' + bataNo : ''}`;
  }
  
  return getDisplayPlotNo(fallbackPlotNo, stateLgd, mouzaLgd, plotTy);
}

/**
 * Automatically determines optional plot fields based on state and primary plot type.
 */
export function autoSetOptionalPlotFields(
  stateLgd: string | number | bigint | undefined,
  primaryPlotTy: string,
  primaryPlotNumber: string,
  primaryBataNo: string
) {
  if (!stateLgd || !primaryPlotTy) return null;
  const stateStr = stateLgd.toString();

  const rule = proposalConfig.plotAutoSetRules.find(r => 
    r.stateLgd === stateStr && (r.primaryPlotTypes as readonly string[]).includes(primaryPlotTy)
  );

  if (rule) {
    return {
      opt_plot_ty: rule.autoSetOptPlotType,
      opt_plot: rule.copyPlotNumber ? primaryPlotNumber : '',
      opt_bata: rule.copyPlotNumber ? primaryBataNo : ''
    };
  }

  return null;
}
