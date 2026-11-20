/**
 * Proposal Utility functions for resolving human-readable titles, descriptions,
 * and deduplicated subtitles for Land Acquisition Proposals.
 */

/**
 * Checks whether a string resembles a machine code, reference number, or identifier
 * rather than a descriptive human title.
 * Examples of code-like strings: "ECL/4101/4103/0001/ACQ/0002", "PROP-2026-M2", "ACQ_001".
 */
export function isCodeLike(str?: string | null): boolean {
  if (!str) return true
  const trimmed = str.trim()
  if (!trimmed) return true

  // If there are spaces, it's typically a phrase or sentence (e.g. "For coal mining purpose")
  if (trimmed.includes(' ')) {
    // Check if it's just a repeated code with whitespace
    return false
  }

  // Alphanumeric with slashes, hyphens, or underscores with no spaces is a code
  if (/[A-Z0-9]/i.test(trimmed) && (/[\/\-_]/.test(trimmed) || /^[A-Z0-9]+$/i.test(trimmed))) {
    return true
  }

  return false
}

/**
 * Strips bracketed code suffixes from project names, e.g.:
 * "Bankola CoalMine OCP Phase-I (ECL/4101/4103/0001)" -> "Bankola CoalMine OCP Phase-I"
 */
export function cleanProjectName(name?: string | null): string {
  if (!name) return 'Project'
  const trimmed = name.trim()
  const cleaned = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim()
  return cleaned || 'Project'
}

/**
 * Resolves a clean, descriptive proposal title.
 * Avoids showing raw reference codes (like "ECL/4101/4103/0001/ACQ/0002") as the title.
 */
export function resolveProposalTitle(
  purposeJustification?: string | null,
  projectName?: string | null,
  proposalNo?: string | null
): string {
  const cleanProj = cleanProjectName(projectName)
  const defaultTitle = `${cleanProj} Land Acquisition Proposal`

  if (!purposeJustification) return defaultTitle

  const trimmed = purposeJustification.trim()
  if (!trimmed) return defaultTitle

  // If purpose_justification is identical to proposal_no
  if (proposalNo && trimmed.toLowerCase() === proposalNo.trim().toLowerCase()) {
    return defaultTitle
  }

  // If purpose_justification is a machine code (e.g. ECL/..., PROP-...)
  if (isCodeLike(trimmed)) {
    return defaultTitle
  }

  return trimmed
}

/**
 * Resolves description, suppressing it if it merely mirrors the proposal reference code.
 */
export function resolveProposalDescription(
  purposeJustification?: string | null,
  proposalNo?: string | null
): string {
  if (!purposeJustification) return ''
  const trimmed = purposeJustification.trim()
  if (!trimmed) return ''

  if (proposalNo && trimmed.toLowerCase() === proposalNo.trim().toLowerCase()) {
    return ''
  }

  if (isCodeLike(trimmed)) {
    return ''
  }

  return trimmed
}

/**
 * Deduplicates area office and colliery/mine labels to prevent redundancies like:
 * "BANKOLA AREA • BANKOLA AO" where "AO" is simply the Bankola Area Office.
 */
export function deduplicateAreaAndMine(areaOffice?: string | null, mine?: string | null): string[] {
  const cleanArea = (areaOffice || '').trim()
  const cleanMine = (mine || '').trim()

  if (!cleanArea && !cleanMine) return []
  if (!cleanArea) return [cleanMine]
  if (!cleanMine || cleanMine.toUpperCase() === 'UNK') return [cleanArea]

  // Normalize base names by stripping administrative suffixes
  const baseArea = cleanArea.replace(/\b(area|area office|ao|office)\b/gi, '').trim().toLowerCase()
  const baseMine = cleanMine.replace(/\b(area|area office|ao|colliery|mine|office)\b/gi, '').trim().toLowerCase()

  // If mine is literally "AO" / Area Office of the same area or matches base name with AO suffix
  if (baseMine && baseMine === baseArea) {
    if (/\b(ao|area office|area)\b/i.test(cleanMine)) {
      return [cleanArea]
    }
  }

  if (cleanMine.toLowerCase() === cleanArea.toLowerCase()) {
    return [cleanArea]
  }

  return [cleanArea, cleanMine]
}

export interface ResolveProposalSubtitleOptions {
  title: string
  description?: string | null
  proposalNo?: string | null
  projectName?: string | null
  areaOffice?: string | null
  mineCd?: string | null
  totalAreaAcres?: string | number | null
  plotsCount?: number | null
}

/**
 * Constructs a clean, contextual subtitle without redundant duplicate entries.
 */
export function resolveProposalSubtitle(opts: ResolveProposalSubtitleOptions): string {
  const {
    title,
    description,
    proposalNo,
    projectName,
    areaOffice,
    mineCd,
    totalAreaAcres,
    plotsCount,
  } = opts

  const cleanProj = cleanProjectName(projectName)
  const titleLower = title.toLowerCase()

  // Check if title already includes project name
  const titleContainsProject = cleanProj !== 'Project' && titleLower.includes(cleanProj.toLowerCase())

  // Valid human description (not code, not matching title or proposal_no)
  const cleanDesc = description?.trim()
  const hasValidDesc = Boolean(
    cleanDesc &&
    cleanDesc.toLowerCase() !== titleLower &&
    cleanDesc.toLowerCase() !== (proposalNo || '').trim().toLowerCase() &&
    !isCodeLike(cleanDesc)
  )

  // Format acreage without floating-point noise (e.g. 7.388999999999999 -> 7.389 Acres)
  const acresNum = Number(totalAreaAcres)
  const formattedAcres =
    !isNaN(acresNum) && acresNum > 0
      ? `${Number(acresNum.toFixed(4))} Acres`
      : ''

  // Location deduplication
  const locations = deduplicateAreaAndMine(areaOffice, mineCd)

  // Plots count
  const formattedPlots = plotsCount && plotsCount > 0 ? `${plotsCount} ${plotsCount === 1 ? 'Plot' : 'Plots'}` : ''

  const parts: string[] = []

  if (hasValidDesc) {
    parts.push(cleanDesc!)
  } else if (!titleContainsProject && cleanProj !== 'Project') {
    parts.push(cleanProj)
  }

  parts.push(...locations)

  if (formattedAcres) {
    parts.push(formattedAcres)
  }

  if (formattedPlots && !hasValidDesc) {
    parts.push(formattedPlots)
  }

  return parts.filter(Boolean).join(' • ')
}
