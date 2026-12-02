import Decimal from 'decimal.js'

export interface ClaimPlotInput {
  plot_schedule_id?: string | bigint | null
  khatian_no?: string | null
  claimed_area: number | string | Decimal
  claimant_name: string
  ownership_source?: string
  deed_reg_no?: string | null
  deed_date?: Date | string | null
  deed_seller_name?: string | null
}

export interface ShareCandidate {
  share_reg_id: string | null
  is_virtual?: boolean
  schedule_id?: string | bigint | null
  khatian_no?: string | null
  share_area: number | string | Decimal
  owner_name?: string | null
  share_status?: string
  deed_reg_no?: string | null
}

export interface ShareMatchResult {
  tally_status: 'MATCH' | 'PENDING_REVIEW' | 'MISMATCH'
  tally_score: number
  matched_share_id: string | null
  candidate_share_id?: string | null
  discrepancy_reasons: string[]
  match_detail: {
    tier: 1 | 2 | 3
    khatian: 'exact' | 'mismatch'
    acres: 'exact' | 'partial' | 'excess'
    name_similarity: number
    declared_acres: number
    slice_acres: number
    declared_khatian: string
    slice_khatian: string
    ownership_source: string
    discrepancy_reasons: string[]
    candidate_share_id?: string | null
    notes: string
  }
}

export class NameNormalizer {
  private static readonly HONORIFICS = new Set([
    'shri',
    'sri',
    'smt',
    'shrimati',
    'late',
    'lt',
    'kumar',
    'kumari',
    'kr',
    'md',
    'mohd',
    'mohammad',
    'dr',
    'mr',
    'mrs',
    'ms',
    'babu',
  ])

  private static readonly RELATIONSHIPS = new Set([
    'so',
    'do',
    'wo',
    'co',
  ])

  /**
   * Normalizes Indian legal names:
   * 1. Lowercase & trim
   * 2. Unicode NFD diacritics removal
   * 3. Strip relationship prefixes like w/o, s/o, d/o, c/o
   * 4. Strip non-alphanumeric punctuation
   * 5. Filter honorific prefixes/titles and standalone relationship tokens
   */
  static normalize(rawName: string): string {
    if (!rawName) return ''

    // Lowercase and strip diacritics
    let cleaned = rawName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    // Strip relationship prefix phrases before punctuation conversion
    cleaned = cleaned.replace(/\b(s|d|w|c)\s*\/\s*o\b/gi, ' ')
    cleaned = cleaned.replace(/\b(son|daughter|wife|care)\s+of\b/gi, ' ')

    // Remove punctuation, convert to spaces
    cleaned = cleaned.replace(/[^a-z0-9\s]/gi, ' ')

    const tokens = cleaned
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)

    if (tokens.length === 0) return ''

    // Filter out honorifics and relationship tokens
    const filteredTokens = tokens.filter(
      (token) => !this.HONORIFICS.has(token) && !this.RELATIONSHIPS.has(token)
    )

    // If all tokens were filtered out (e.g. name was literally "Kumar"), fallback to raw tokens
    const finalTokens = filteredTokens.length > 0 ? filteredTokens : tokens
    return finalTokens.join(' ')
  }
}

export class JaroWinkler {
  /**
   * Calculates standard Jaro-Winkler distance between two strings (0.0 to 1.0)
   */
  static similarity(s1: string, s2: string): number {
    if (s1 === s2) return 1.0
    if (!s1 || !s2) return 0.0

    const len1 = s1.length
    const len2 = s2.length

    const matchWindow = Math.max(Math.floor(Math.max(len1, len2) / 2) - 1, 0)

    const s1Matches = new Array(len1).fill(false)
    const s2Matches = new Array(len2).fill(false)

    let matches = 0
    for (let i = 0; i < len1; i++) {
      const start = Math.max(0, i - matchWindow)
      const end = Math.min(len2 - 1, i + matchWindow)

      for (let j = start; j <= end; j++) {
        if (!s2Matches[j] && s1[i] === s2[j]) {
          s1Matches[i] = true
          s2Matches[j] = true
          matches++
          break
        }
      }
    }

    if (matches === 0) return 0.0

    let transpositions = 0
    let k = 0
    for (let i = 0; i < len1; i++) {
      if (s1Matches[i]) {
        while (!s2Matches[k]) k++
        if (s1[i] !== s2[k]) transpositions++
        k++
      }
    }

    const t = transpositions / 2
    const jaro = (matches / len1 + matches / len2 + (matches - t) / matches) / 3

    // Winkler prefix bonus (standard p = 0.1, max 4 prefix chars)
    let prefix = 0
    const maxPrefix = Math.min(4, Math.min(len1, len2))
    while (prefix < maxPrefix && s1[prefix] === s2[prefix]) {
      prefix++
    }

    const jaroWinkler = jaro + prefix * 0.1 * (1 - jaro)
    return Math.min(1.0, Math.max(0.0, jaroWinkler))
  }

  /**
   * Token-aware legal name similarity combining token Jaro-Winkler and token coverage
   */
  static nameSimilarity(n1: string, n2: string): number {
    if (!n1 || !n2) return 0.0
    if (n1 === n2) return 1.0

    const t1 = n1.split(/\s+/).filter(Boolean)
    const t2 = n2.split(/\s+/).filter(Boolean)

    if (t1.length === 0 || t2.length === 0) return 0.0

    // If both are single words, use pure Jaro-Winkler
    if (t1.length === 1 && t2.length === 1) {
      return this.similarity(t1[0], t2[0])
    }

    // For multi-token names, match tokens greedily
    const used2 = new Set<number>()
    let matchedScore = 0
    let matchedCount = 0

    for (let i = 0; i < t1.length; i++) {
      let bestSim = 0
      let bestIdx = -1
      for (let j = 0; j < t2.length; j++) {
        if (used2.has(j)) continue
        const sim = this.similarity(t1[i], t2[j])
        if (sim > bestSim) {
          bestSim = sim
          bestIdx = j
        }
      }
      if (bestSim >= 0.7 && bestIdx !== -1) {
        used2.add(bestIdx)
        matchedScore += bestSim
        matchedCount++
      }
    }

    const maxTokens = Math.max(t1.length, t2.length)
    const tokenRatio = maxTokens > 0 ? matchedScore / maxTokens : 0.0
    const tokenCoverage = (2 * matchedCount) / (t1.length + t2.length)

    const composite = (tokenRatio + tokenCoverage) / 2
    return Math.min(1.0, Math.max(0.0, Number(composite.toFixed(4))))
  }
}

export class ShareMatchService {
  private static readonly ACRE_TOLERANCE = new Decimal('0.0001')
  private static readonly PERCENT_TOLERANCE = new Decimal('10') // 10%

  /**
   * Match a declared claim plot against candidate share register records for the plot.
   */
  static match(claimPlot: ClaimPlotInput, candidates: ShareCandidate[]): ShareMatchResult {
    if (!candidates || candidates.length === 0) {
      return this.buildNoCandidateMismatch(claimPlot)
    }

    const normalizedDeclaredKhatian = this.normalizeKhatian(claimPlot.khatian_no)
    const declaredDeed = (claimPlot.deed_reg_no || '').trim().toLowerCase()

    // Filter candidates matching khatian or deed registration
    const matchedCandidates = candidates.filter((c) => {
      const candidateKhatian = this.normalizeKhatian(c.khatian_no)
      const khatianMatch = candidateKhatian.length > 0 && candidateKhatian === normalizedDeclaredKhatian
      const candidateDeed = (c.deed_reg_no || '').trim().toLowerCase()
      const deedMatch = declaredDeed.length > 0 && candidateDeed.length > 0 && candidateDeed === declaredDeed
      return khatianMatch || deedMatch
    })

    if (matchedCandidates.length === 0) {
      return {
        tally_status: 'MISMATCH',
        tally_score: 0.0,
        matched_share_id: null,
        candidate_share_id: null,
        discrepancy_reasons: ['Khatian or deed not found in share register for this plot'],
        match_detail: {
          tier: 3,
          khatian: 'mismatch',
          acres: 'excess',
          name_similarity: 0.0,
          declared_acres: new Decimal(claimPlot.claimed_area || 0).toNumber(),
          slice_acres: 0.0,
          declared_khatian: claimPlot.khatian_no || '',
          slice_khatian: '',
          ownership_source: claimPlot.ownership_source || 'RECORDED_OWNER',
          discrepancy_reasons: ['Khatian or deed not found in share register for this plot'],
          candidate_share_id: null,
          notes: 'Khatian or deed not found in share register for this plot',
        },
      }
    }

    // Evaluate each candidate
    const evaluatedResults = matchedCandidates.map((c) => this.matchSingle(claimPlot, c))

    // Sort: MATCH (tier 1) > PENDING_REVIEW (tier 2) > MISMATCH (tier 3), then highest tally_score
    evaluatedResults.sort((a, b) => {
      const tierDiff = a.match_detail.tier - b.match_detail.tier
      if (tierDiff !== 0) return tierDiff
      return b.tally_score - a.tally_score
    })

    return evaluatedResults[0]
  }

  /**
   * Compare a claim plot against a single share candidate
   */
  static matchSingle(claimPlot: ClaimPlotInput, share: ShareCandidate): ShareMatchResult {
    const declaredKhatian = this.normalizeKhatian(claimPlot.khatian_no)
    const sliceKhatian = this.normalizeKhatian(share.khatian_no)
    const khatianExact = declaredKhatian.length > 0 && declaredKhatian === sliceKhatian

    const declaredDeed = (claimPlot.deed_reg_no || '').trim().toLowerCase()
    const sliceDeed = (share.deed_reg_no || '').trim().toLowerCase()
    const deedExact = declaredDeed.length > 0 && declaredDeed === sliceDeed

    const claimedArea = new Decimal(claimPlot.claimed_area || 0)
    const shareArea = new Decimal(share.share_area || 0)
    const areaDiff = claimedArea.minus(shareArea).abs()

    const isExactArea = areaDiff.lte(this.ACRE_TOLERANCE)

    let diffPercent = new Decimal(0)
    if (shareArea.isZero()) {
      diffPercent = claimedArea.isZero() ? new Decimal(0) : new Decimal(100)
    } else {
      diffPercent = areaDiff.dividedBy(shareArea).times(100)
    }

    const isWithin10Percent = diffPercent.lte(this.PERCENT_TOLERANCE)
    const isAreaMismatch = diffPercent.gt(this.PERCENT_TOLERANCE)

    // Acres status classification
    let acresStatus: 'exact' | 'partial' | 'excess' = 'exact'
    if (!isExactArea) {
      acresStatus = claimedArea.lt(shareArea) ? 'partial' : 'excess'
    }

    // Name normalization and similarity
    const normClaimant = NameNormalizer.normalize(claimPlot.claimant_name || '')
    const normOwner = NameNormalizer.normalize(share.owner_name || '')
    const nameSimilarity = JaroWinkler.nameSimilarity(normClaimant, normOwner)
    const roundedNameSimilarity = Number(nameSimilarity.toFixed(4))

    const ownershipSource = (claimPlot.ownership_source || 'RECORDED_OWNER').toUpperCase()
    const isInherited = ownershipSource === 'INHERITED'
    const isPurchased = ownershipSource === 'PURCHASED'

    const discrepancy_reasons: string[] = []

    if (!khatianExact && !deedExact) {
      discrepancy_reasons.push(
        `Declared khatian "${claimPlot.khatian_no || ''}" differs from share register "${share.khatian_no || ''}"`
      )
    }

    if (!isExactArea) {
      if (isAreaMismatch) {
        discrepancy_reasons.push(
          `Claimed area (${claimedArea.toFixed(4)} ac) differs from share register (${shareArea.toFixed(4)} ac) by ${diffPercent.toFixed(2)}% (exceeds 10% threshold)`
        )
      } else {
        discrepancy_reasons.push(
          `Claimed area (${claimedArea.toFixed(4)} ac) differs from share register (${shareArea.toFixed(4)} ac) within 10% threshold (${diffPercent.toFixed(2)}%, requires officer verification)`
        )
      }
    }

    if (isInherited) {
      discrepancy_reasons.push(
        'Inherited claim: requires BL&LRO authentication and genealogical chart'
      )
    } else if (isPurchased) {
      discrepancy_reasons.push('Purchased claim: requires registered sale deed title verification')
    }

    // 3-Tier Triage Evaluation
    let tally_status: 'MATCH' | 'PENDING_REVIEW' | 'MISMATCH'
    let tally_score = 0.5
    let tier: 1 | 2 | 3 = 2

    // Scenario A: Exact MATCH (Tier 1)
    // Hard statutory keys (khatian_exact && acres_exact && !isInherited && !isPurchased) evaluate to Tier 1 MATCH.
    // Name similarity is informational triage only.
    if (khatianExact && isExactArea && !isInherited && !isPurchased) {
      tally_status = 'MATCH'
      tier = 1
      tally_score = 1.0000

      const tier1Discrepancies = [...discrepancy_reasons]
      if (nameSimilarity < 0.9) {
        tier1Discrepancies.push(
          `Name variation noted: claimant "${claimPlot.claimant_name}" vs recorded owner "${share.owner_name || ''}" (similarity: ${roundedNameSimilarity}). Informational triage only; matched on hard keys.`
        )
      }

      return {
        tally_status,
        tally_score,
        matched_share_id: share.share_reg_id,
        candidate_share_id: share.share_reg_id,
        discrepancy_reasons: tier1Discrepancies,
        match_detail: {
          tier,
          khatian: 'exact',
          acres: 'exact',
          name_similarity: roundedNameSimilarity,
          declared_acres: claimedArea.toNumber(),
          slice_acres: shareArea.toNumber(),
          declared_khatian: claimPlot.khatian_no || '',
          slice_khatian: share.khatian_no || '',
          ownership_source: claimPlot.ownership_source || 'RECORDED_OWNER',
          discrepancy_reasons: tier1Discrepancies,
          candidate_share_id: share.share_reg_id,
          notes: tier1Discrepancies.length > 0
            ? tier1Discrepancies.join('; ')
            : 'Exact match verified against share register',
        },
      }
    }

    // Non-Tier 1 name discrepancy evaluation
    if (nameSimilarity < 0.7) {
      if (!isInherited && !isPurchased) {
        discrepancy_reasons.push(
          `Claimant name "${claimPlot.claimant_name}" does not match recorded owner "${share.owner_name || ''}" (similarity: ${roundedNameSimilarity} < 0.70)`
        )
      }
    } else if (nameSimilarity < 0.9) {
      if (!isInherited && !isPurchased) {
        discrepancy_reasons.push(
          `Claimant name "${claimPlot.claimant_name}" requires review against recorded owner "${share.owner_name || ''}" (similarity: ${roundedNameSimilarity} between 0.70 and 0.89)`
        )
      }
    }

    // Scenario B: MISMATCH (Tier 3)
    // Neither khatian nor deed matches, hard area diff > 10% (unless valid partial inherited), or hard name mismatch < 0.70 (and not inherited/purchased)
    const isHardAreaMismatch = isAreaMismatch && (!isInherited || claimedArea.gt(shareArea.times(1.1)))
    const isHardNameMismatch = nameSimilarity < 0.7 && !isInherited && !isPurchased
    const hasIdentifierMatch = khatianExact || deedExact

    if (!hasIdentifierMatch || isHardAreaMismatch || isHardNameMismatch) {
      tally_status = 'MISMATCH'
      tier = 3
      tally_score = Math.min(0.69, Math.max(0.1, Number((nameSimilarity * 0.5).toFixed(4))))
      return {
        tally_status,
        tally_score,
        matched_share_id: null,
        candidate_share_id: share.share_reg_id,
        discrepancy_reasons,
        match_detail: {
          tier,
          khatian: khatianExact ? 'exact' : 'mismatch',
          acres: acresStatus,
          name_similarity: roundedNameSimilarity,
          declared_acres: claimedArea.toNumber(),
          slice_acres: shareArea.toNumber(),
          declared_khatian: claimPlot.khatian_no || '',
          slice_khatian: share.khatian_no || '',
          ownership_source: claimPlot.ownership_source || 'RECORDED_OWNER',
          discrepancy_reasons,
          candidate_share_id: share.share_reg_id,
          notes: discrepancy_reasons.join('; ') || 'Discrepancy detected during share tally',
        },
      }
    }

    // Scenario C: PENDING_REVIEW (Tier 2)
    // Hard identifier (khatian or deed) matches, but isInherited, isPurchased, area within 10%, or name score between 0.70 and 0.89
    tally_status = 'PENDING_REVIEW'
    tier = 2

    let pendingScore = 0.5
    if (khatianExact || deedExact) pendingScore += 0.2
    if (isExactArea) pendingScore += 0.1
    else if (isWithin10Percent) pendingScore += 0.05
    pendingScore += Number((nameSimilarity * 0.1).toFixed(4))
    tally_score = Math.min(0.89, Math.max(0.7, Number(pendingScore.toFixed(4))))

    return {
      tally_status,
      tally_score,
      matched_share_id: null, // Remains unlinked until officer review
      candidate_share_id: share.share_reg_id,
      discrepancy_reasons,
      match_detail: {
        tier,
        khatian: khatianExact ? 'exact' : (deedExact ? 'exact' : 'mismatch'),
        acres: acresStatus,
        name_similarity: roundedNameSimilarity,
        declared_acres: claimedArea.toNumber(),
        slice_acres: shareArea.toNumber(),
        declared_khatian: claimPlot.khatian_no || '',
        slice_khatian: share.khatian_no || '',
        ownership_source: claimPlot.ownership_source || 'RECORDED_OWNER',
        discrepancy_reasons,
        candidate_share_id: share.share_reg_id,
        notes: discrepancy_reasons.join('; ') || 'Officer scrutiny required',
      },
    }
  }

  private static normalizeKhatian(khatian?: string | null): string {
    if (!khatian) return ''
    const cleaned = khatian.trim().toLowerCase()
    // Strip leading zeros for numeric khatians (e.g. "0101" -> "101")
    return cleaned.replace(/^0+(?=\d)/, '')
  }

  private static buildNoCandidateMismatch(claimPlot: ClaimPlotInput): ShareMatchResult {
    const claimedArea = new Decimal(claimPlot.claimed_area || 0)
    return {
      tally_status: 'MISMATCH',
      tally_score: 0.0,
      matched_share_id: null,
      candidate_share_id: null,
      discrepancy_reasons: ['No share register records found for this plot schedule'],
      match_detail: {
        tier: 3,
        khatian: 'mismatch',
        acres: 'excess',
        name_similarity: 0.0,
        declared_acres: claimedArea.toNumber(),
        slice_acres: 0.0,
        declared_khatian: claimPlot.khatian_no || '',
        slice_khatian: '',
        ownership_source: claimPlot.ownership_source || 'RECORDED_OWNER',
        discrepancy_reasons: ['No share register records found for this plot schedule'],
        candidate_share_id: null,
        notes: 'No share register records found for this plot schedule',
      },
    }
  }
}
