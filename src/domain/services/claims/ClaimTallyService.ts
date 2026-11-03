export interface TallyDeclaredInput {
  khatian_no?: string | null
  own_share_acres: number
  claimant_name?: string | null
  ownership_source?: string
  deed_reg_no?: string | null
}

export interface TallySliceInput {
  khatian_no?: string | null
  share_acres: number
  owner_name?: string | null
  share_status?: string
  deed_reg_no?: string | null
}

export interface TallyResult {
  match_status: 'MATCH' | 'PENDING_REVIEW' | 'REJECTED'
  match_score: number
  match_detail: {
    khatian: 'exact' | 'mismatch'
    acres: 'exact' | 'partial' | 'excess'
    name_similarity: number
    declared_acres: number
    slice_acres: number
    declared_khatian: string
    slice_khatian: string
    ownership_source: string
    tier: 1 | 2
    notes?: string
  }
}

export class ClaimTallyService {
  /**
   * Evaluates declared citizen ownership claim against registered share slice.
   * Hard keys (khatian exact AND acres exact) evaluate to Tier 1 MATCH.
   * Inherited, purchased, or partial/excess acreages route to Tier 2 PENDING_REVIEW.
   * Name similarity is calculated strictly for triage / officer reference and never gates Tier 1.
   */
  static evaluateMatch(declared: TallyDeclaredInput, slice: TallySliceInput): TallyResult {
    const declaredKhatian = (declared.khatian_no || '').trim().toLowerCase()
    const sliceKhatian = (slice.khatian_no || '').trim().toLowerCase()
    const khatianExact = declaredKhatian.length > 0 && declaredKhatian === sliceKhatian

    const declaredDeed = (declared.deed_reg_no || '').trim().toLowerCase()
    const sliceDeed = (slice.deed_reg_no || '').trim().toLowerCase()
    const deedExact = declaredDeed.length > 0 && declaredDeed === sliceDeed

    const declaredAcres = Number(declared.own_share_acres) || 0
    const sliceAcres = Number(slice.share_acres) || 0
    const acreDiff = Math.abs(declaredAcres - sliceAcres)
    const acresExact = acreDiff <= 0.0001

    let acresStatus: 'exact' | 'partial' | 'excess' = 'exact'
    if (!acresExact) {
      acresStatus = declaredAcres < sliceAcres ? 'partial' : 'excess'
    }

    const nameSimilarity = this.computeStringSimilarity(
      declared.claimant_name || '',
      slice.owner_name || ''
    )

    const ownershipSource = declared.ownership_source || 'RECORDED_OWNER'
    const isInherited = ownershipSource.toUpperCase() === 'INHERITED'
    const isPurchased = ownershipSource.toUpperCase() === 'PURCHASED'

    // Hard keys exact + RECORDED_OWNER => Tier 1 MATCH
    if (khatianExact && acresExact && !isInherited && !isPurchased) {
      let notes: string | undefined = undefined
      if (nameSimilarity < 0.9) {
        notes = `Name variation noted: claimant "${declared.claimant_name || ''}" vs recorded owner "${slice.owner_name || ''}" (similarity: ${Number(nameSimilarity.toFixed(4))}). Informational triage only; matched on hard keys.`
      }

      return {
        match_status: 'MATCH',
        match_score: 1.0000,
        match_detail: {
          khatian: 'exact',
          acres: 'exact',
          name_similarity: Number(nameSimilarity.toFixed(4)),
          declared_acres: declaredAcres,
          slice_acres: sliceAcres,
          declared_khatian: declared.khatian_no || '',
          slice_khatian: slice.khatian_no || '',
          ownership_source: ownershipSource,
          tier: 1,
          notes,
        },
      }
    }

    // Tier 2: PENDING_REVIEW (Officer scrutiny required)
    let score = 0.5000
    if (khatianExact || deedExact) score += 0.2500
    if (acresExact) score += 0.1500
    score += Number((nameSimilarity * 0.1).toFixed(4))

    let notes = 'Officer scrutiny required'
    if (isInherited) {
      notes = 'Inherited claim: requires BL&LRO authentication and genealogical chart'
    } else if (isPurchased) {
      notes = 'Purchased claim: requires registered sale deed title verification'
    } else if (acresStatus === 'excess') {
      notes = 'Declared acreage exceeds recorded slice acreage'
    } else if (!khatianExact && !deedExact) {
      notes = 'Declared khatian number differs from registered slice'
    }

    return {
      match_status: 'PENDING_REVIEW',
      match_score: Math.min(0.9900, Math.max(0.1000, Number(score.toFixed(4)))),
      match_detail: {
        khatian: khatianExact ? 'exact' : (deedExact ? 'exact' : 'mismatch'),
        acres: acresStatus,
        name_similarity: Number(nameSimilarity.toFixed(4)),
        declared_acres: declaredAcres,
        slice_acres: sliceAcres,
        declared_khatian: declared.khatian_no || '',
        slice_khatian: slice.khatian_no || '',
        ownership_source: ownershipSource,
        tier: 2,
        notes,
      },
    }
  }

  /**
   * Bigram-based Dice coefficient for robust Indian name similarity across transliterations
   */
  private static computeStringSimilarity(str1: string, str2: string): number {
    const s1 = str1.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
    const s2 = str2.trim().toLowerCase().replace(/[^a-z0-9]/g, '')

    if (!s1 || !s2) return 0
    if (s1 === s2) return 1
    if (s1.length < 2 || s2.length < 2) return 0

    const getBigrams = (str: string) => {
      const bigrams = new Set<string>()
      for (let i = 0; i < str.length - 1; i++) {
        bigrams.add(str.slice(i, i + 2))
      }
      return bigrams
    }

    const b1 = getBigrams(s1)
    const b2 = getBigrams(s2)

    let intersection = 0
    for (const bg of b1) {
      if (b2.has(bg)) intersection++
    }

    return (2 * intersection) / (b1.size + b2.size)
  }
}
