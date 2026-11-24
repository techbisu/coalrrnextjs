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

  // Auto-detect composite plot numbers when length >= 10 (e.g. 192802004113: 2 state + 7 mouza + 1 type + plot, or 19305011081201: 2 state + 8 mouza + 1 type + plot)
  if (/^\d{10,}$/.test(str)) {
    if (str.length >= 14) {
      const typeCode = str[10]; // 11th char (0-indexed 10 for 8-digit mouza)
      const typeLabel = typeCode === '1' ? 'LR' : typeCode === '2' ? 'RS' : typeCode === '3' ? 'CS' : 'LR';
      const plotPart = str.slice(11).replace(/^0+/, '');
      if (plotPart) {
        return `${typeLabel} ${plotPart}`;
      }
    } else if (str.length >= 11) {
      const typeCode = str[9]; // 10th char (0-indexed 9 for 7-digit mouza)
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

  // Handle string starting with or containing LR, RS, or CS
  const typeMatch = str.match(/(?:^|\d+)(LR|RS|CS)[\s_\-]*0*(\d+.*)$/i);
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
 * Canonical Land Record Type Definitions
 */
export const LAND_RECORD_TYPES = [
  { code: '1', label: 'LR', description: 'Land Reforms (Hal / Current)' },
  { code: '2', label: 'RS', description: 'Revisional Settlement (Sabik)' },
  { code: '3', label: 'CS', description: 'Cadastral Survey' },
] as const;

/**
 * Generates canonical khatian_id: mouza_lgd + khatian_type (int: '1'|'2'|'3') + sanitized khatian_number
 * Replaces any special character '/' in khatian_no with '_' (e.g., '345/2' -> '345_2')
 */
export function generateKhatianId({
  mouzaLgd,
  khatianType,
  khatianNo,
}: {
  mouzaLgd: string | number | bigint;
  khatianType: string | number | null | undefined;
  khatianNo: string;
}): string {
  const safeMouzaLgd = mouzaLgd ? String(mouzaLgd).trim() : '';
  const typeCode = getPlotTypeCode(khatianType) || '1';
  const cleanNo = String(khatianNo || '').trim().replace(/\//g, '_');
  return `${safeMouzaLgd}${typeCode}${cleanNo}`.trim();
}

/**
 * Returns canonical single-digit database code for plot/khatian type:
 * '1' = LR, '2' = RS, '3' = CS
 */
export function getPlotTypeCode(typeVal: string | number | null | undefined): string {
  if (!typeVal) return '1'; // Default to LR (West Bengal Hal)
  const val = String(typeVal).trim().toUpperCase();
  if (val === '1' || val === 'LR' || val.startsWith('LR')) return '1';
  if (val === '2' || val === 'RS' || val.startsWith('RS')) return '2';
  if (val === '3' || val === 'CS' || val.startsWith('CS')) return '3';
  return '1';
}

/**
 * Returns human-readable label for plot/khatian type:
 * '1' -> 'LR', '2' -> 'RS', '3' -> 'CS'
 */
export function getPlotTypeLabel(typeVal: string | number | null | undefined): string {
  if (!typeVal) return 'LR';
  const val = String(typeVal).trim().toUpperCase();
  if (val === '1' || val === 'LR' || val.startsWith('LR')) return 'LR';
  if (val === '2' || val === 'RS' || val.startsWith('RS')) return 'RS';
  if (val === '3' || val === 'CS' || val.startsWith('CS')) return 'CS';
  return 'LR';
}

/**
 * Automatically extracts the plot/khatian type code and display label from any plot item or string.
 */
export function extractPlotType(plotItem: any): { code: string; label: string } {
  if (!plotItem) return { code: '1', label: 'LR' };
  
  if (typeof plotItem === 'object') {
    // Note: Do NOT fall back to land_type (e.g. 'Agricultural'), which is land classification, not tenancy type
    const directTy = plotItem.khatian_type || plotItem.plot_ty;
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
 * Generates a human-readable format for the plot number (e.g., "LR 42/12", "LR 101").
 * Strips composite LGD prefixes and attaches tenancy type tag.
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
  fallbackPlotNo?: string | null;
  stateLgd?: string | number | bigint | null;
  mouzaLgd?: string | number | bigint | null;
}): string {
  const typeLabel = getPlotTypeLabel(plotTy);
  const raw = plotNumber || fallbackPlotNo || '';
  if (!raw) return '—';

  const cleanNum = extractCleanPlotNumber(raw, stateLgd, mouzaLgd, plotTy);
  const cleanBata = bataNo ? String(bataNo).trim() : '';

  // If cleanNum already has a slash (e.g. "101/2"), don't duplicate bataNo
  if (cleanBata && !cleanNum.includes('/')) {
    return `${typeLabel} ${cleanNum}/${cleanBata}`;
  }

  return `${typeLabel} ${cleanNum || raw}`;
}

/**
 * Strips mouza_lgd and khatian_type prefixes from composite khatian IDs and restores '/' from '_'.
 * e.g. '28190521345_2' -> '345/2', '345_2' -> '345/2', 'Kh-102' -> '102'.
 */
export function extractCleanKhatianNumber(
  khatianNo: any,
  mouzaLgd?: string | number | bigint | null,
  khatianType?: string | number | null
): string {
  if (!khatianNo && khatianNo !== 0) return '';
  let str = String(khatianNo).trim();

  const mLgd = mouzaLgd ? String(mouzaLgd).trim() : '';
  if (mLgd && str.startsWith(mLgd)) {
    str = str.slice(mLgd.length);
    const tCode = khatianType ? getPlotTypeCode(khatianType) : '';
    if (tCode && str.startsWith(tCode)) {
      str = str.slice(tCode.length);
    } else if (/^[123]/.test(str)) {
      str = str.slice(1);
    }
  }

  // Auto-detect composite khatian IDs (e.g. 7-digit mouza + 1-digit type + khatian)
  if (/^\d{8,}/.test(str) && str.length >= 9) {
    str = str.slice(8);
  }

  // Strip prefixes like "Kh:", "Kh-", "Kh ", "Khatian "
  str = str.replace(/^(?:khatian|kh)[\s:_\-]*/i, '');

  // Strip leading LR / RS / CS
  str = str.replace(/^(?:LR|RS|CS)[\s_\-]*/i, '');

  // Replace '_' with '/' for bata khatian
  str = str.replace(/_/g, '/');

  // Strip leading zeros if numeric (e.g. '00102' -> '102')
  if (/^0+\d+/.test(str)) {
    str = str.replace(/^0+(?=\d)/, '');
  }

  return str.trim();
}

/**
 * Returns human-readable formatted khatian number with type label (e.g. 'LR Kh: 102', 'RS Kh: 345/2').
 */
export function formatKhatianHumanReadable({
  khatianNo,
  khatianType,
  mouzaLgd,
  includePrefix = true,
}: {
  khatianNo?: string | number | null;
  khatianType?: string | number | null;
  mouzaLgd?: string | number | bigint | null;
  includePrefix?: boolean;
}): string {
  if (!khatianNo && khatianNo !== 0) return '—';

  const cleanNo = extractCleanKhatianNumber(khatianNo, mouzaLgd, khatianType);
  if (!cleanNo) return '—';

  const typeLabel = getPlotTypeLabel(khatianType);
  if (includePrefix) {
    return `${typeLabel} Kh: ${cleanNo}`;
  }
  return `${typeLabel} ${cleanNo}`;
}

/**
 * Formats Mouza name with J.L. No (e.g. 'Raniganj (J.L. No. 42)').
 */
export function formatMouzaWithJl(mouzaName?: string | null, jlNo?: string | number | null): string {
  const name = mouzaName ? String(mouzaName).trim() : '';
  const jl = jlNo ? String(jlNo).trim() : '';
  if (name && jl) return `${name} (J.L. No. ${jl})`;
  if (name) return name;
  if (jl) return `J.L. No. ${jl}`;
  return '—';
}

/**
 * Resolves and formats Mouza display standard: 'Mouza Name (J.L. No. X)'.
 * Accepts explicit name and jlNo, or attempts resolution from a mouzaLookupMap when only mouzaLgd is given.
 * Never outputs bare unlabelled numeric LGD codes.
 */
export function formatMouzaDisplay(params: {
  mouzaName?: string | null;
  jlNo?: string | number | null;
  mouzaLgd?: string | number | bigint | null;
  mouzaMap?: Record<string, { name?: string; jl_no?: string | number }> | null;
  fallbackText?: string;
}): string {
  const { mouzaName, jlNo, mouzaLgd, mouzaMap, fallbackText } = params;

  // 1. Direct name + JL
  if (mouzaName && jlNo) {
    return formatMouzaWithJl(mouzaName, jlNo);
  }

  // 2. Direct name without JL
  if (mouzaName) {
    return String(mouzaName).trim();
  }

  // 3. Resolve from mouzaMap if mouzaLgd is present
  if (mouzaLgd && mouzaMap) {
    const key = String(mouzaLgd).trim();
    const entry = mouzaMap[key];
    if (entry) {
      if (entry.name && entry.jl_no) {
        return formatMouzaWithJl(entry.name, entry.jl_no);
      }
      if (entry.name) return entry.name;
      if (entry.jl_no) return `J.L. No. ${entry.jl_no}`;
    }
  }

  // 4. If only JL is provided
  if (jlNo) {
    return `J.L. No. ${jlNo}`;
  }

  // 5. If only mouzaLgd is provided without lookup
  if (mouzaLgd) {
    return `Mouza (LGD: ${mouzaLgd})`;
  }

  return fallbackText || '—';
}

/**
 * Universal composite badge / summary formatter for plot + khatian + mouza references.
 * e.g., 'LR 101 (LR Kh: 102) · Raniganj (J.L. No. 42)'
 */
export function formatPlotKhRef(params: {
  plotNo?: string | number | bigint | null;
  khatianNo?: string | number | null;
  mouzaName?: string | null;
  jlNo?: string | number | null;
  plotTy?: string | null;
  khatianType?: string | number | null;
}): string {
  const { plotNo, khatianNo, mouzaName, jlNo, plotTy, khatianType } = params;
  const parts: string[] = [];

  if (plotNo) {
    parts.push(formatPlotHumanReadable({ plotNumber: String(plotNo), plotTy }));
  }

  if (khatianNo) {
    parts.push(`(${formatKhatianHumanReadable({ khatianNo, khatianType })})`);
  }

  const mouzaStr = formatMouzaWithJl(mouzaName, jlNo);
  if (mouzaStr && mouzaStr !== '—') {
    parts.push(`· ${mouzaStr}`);
  }

  return parts.length > 0 ? parts.join(' ') : '—';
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

/**
 * Strips state_lgd, mouza_lgd, and plot_ty prefixes from a raw/composite plot string,
 * returning ONLY the pure plot number (e.g. '1928190521101' -> '101', 'LR 101' -> '101').
 */
export function extractCleanPlotNumber(
  plotNo: any,
  stateLgd?: string | number | bigint | null,
  mouzaLgd?: string | number | bigint | null,
  plotTy?: string | null
): string {
  if (!plotNo && plotNo !== 0) return '';

  let str = String(plotNo).trim();
  const sLgd = stateLgd ? String(stateLgd) : '';
  const mLgd = mouzaLgd ? String(mouzaLgd) : '';

  // Strip LGD prefixes if provided
  if (sLgd && mLgd && str.startsWith(`${sLgd}${mLgd}`)) {
    str = str.slice(`${sLgd}${mLgd}`.length);
    const pCode = plotTy ? getPlotTypeCode(plotTy) : '';
    if (pCode && str.startsWith(pCode)) {
      str = str.slice(pCode.length);
    }
  } else if (mLgd && str.startsWith(mLgd)) {
    str = str.slice(mLgd.length);
    const pCode = plotTy ? getPlotTypeCode(plotTy) : '';
    if (pCode && str.startsWith(pCode)) {
      str = str.slice(pCode.length);
    }
  } else if (sLgd && str.startsWith(sLgd)) {
    str = str.slice(sLgd.length);
  }

  // Auto-detect composite plot numbers when length >= 10 (e.g. 1928190521101: 2 state + 7 mouza + 1 type + plot, or 19305011081201: 2 state + 8 mouza + 1 type + plot)
  if (/^\d{10,}$/.test(str)) {
    if (str.length >= 14) {
      str = str.slice(11); // strip 2 state + 8 mouza + 1 type
    } else if (str.length >= 11) {
      str = str.slice(10); // strip 2 state + 7 mouza + 1 type
    } else if (str.length === 10) {
      str = str.slice(9);
    }
  }

  // Strip type tag (LR / RS / CS or 1 / 2 / 3 with delimiter)
  str = str.replace(/^(LR|RS|CS)[\s_\-]*/i, '');
  if (plotTy) {
    str = str.replace(/^(1|2|3)[\s_\-]+/, '');
  }

  // Handle delimiter separators like "19_101_LR_45"
  if (str.includes('_')) {
    const parts = str.split('_');
    str = parts[parts.length - 1];
  } else if (str.includes('-') && !str.includes('/')) {
    const parts = str.split('-');
    str = parts[parts.length - 1];
  }

  // Strip leading zeros if purely numeric (keep '0' if plot is 0)
  str = str.replace(/^0+(?=\d)/, '');

  return str.trim();
}

/**
 * Resolves a 64-bit integer composite plot ID from a raw/composite plot number.
 * e.g. '1928190521101' -> 1928190521101n
 */
export function resolveCompositePlotId(params: {
  rawPlotNo: string | number | bigint;
  stateLgd?: string | number | bigint | null;
  mouzaLgd?: string | number | bigint | null;
  plotTy?: string | null;
  plotNumber?: string | null;
  bataNo?: string | null;
}): bigint {
  const rawStr = String(params.rawPlotNo).trim();

  // If already a numeric string of 10+ digits, return BigInt directly
  if (/^\d{10,}$/.test(rawStr)) {
    try {
      return BigInt(rawStr);
    } catch {}
  }

  // Otherwise, generate composite string
  const sLgd = params.stateLgd || '19';
  const mLgd = params.mouzaLgd || '2819052';
  const pTyCode = getPlotTypeCode(params.plotTy);
  const pNum = params.plotNumber || extractCleanPlotNumber(rawStr, sLgd, mLgd, params.plotTy) || rawStr;
  const composite = generatePlotNo({
    stateLgd: sLgd,
    mouzaLgd: mLgd,
    plotTy: pTyCode,
    plotNumber: pNum,
    bataNo: params.bataNo || '',
  });

  try {
    return BigInt(composite);
  } catch {
    // Fallback hash/timestamp if non-numeric chars in bata
    const numericOnly = composite.replace(/\D/g, '');
    return BigInt(numericOnly || '0');
  }
}

