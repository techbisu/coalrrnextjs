import crypto from 'crypto'

export interface SubmissionHashPayload {
  chkId: string
  checkableType: string
  checkableId: string
  documentId?: string | null
  userInput?: any
  respondentContext?: any
  entryBy: string
  timestamp?: number | string | Date | null
}

export interface VerifySubmissionPayload {
  chkId?: string
  chk_id?: string
  requirement_id?: string
  checkableType?: string
  checkable_type?: string
  checkableId?: string
  checkable_id?: string
  documentId?: string | null
  document_id?: string | null
  userInput?: any
  user_input?: any
  respondentContext?: any
  respondent_context?: any
  entryBy?: string
  entry_by?: string
  timestamp?: any
  submissionHash?: string
  submission_hash?: string
}

/**
 * Recursively canonicalizes an object by sorting its keys lexicographically
 * and omitting submission_hash / submissionHash properties to ensure deterministic serialization.
 */
export function canonicalize(obj: any): any {
  if (obj === null || typeof obj !== 'object') {
    return obj
  }
  if (obj instanceof Date) {
    return obj.toISOString()
  }
  if (Array.isArray(obj)) {
    return obj.map(canonicalize)
  }
  const sortedKeys = Object.keys(obj).sort()
  const result: Record<string, any> = {}
  for (const key of sortedKeys) {
    // Strip self-referencing hash keys to prevent circular dependencies
    if (key === 'submission_hash' || key === 'submissionHash') {
      continue
    }
    const val = obj[key]
    if (val !== undefined) {
      result[key] = canonicalize(val)
    }
  }
  return result
}

export class ChecklistIntegrityService {
  /**
   * Deterministically stringifies any object with recursive key ordering.
   */
  static canonicalStringify(obj: any): string {
    return JSON.stringify(canonicalize(obj))
  }

  /**
   * Generates a deterministic SHA-256 cryptographic seal for a checklist submission.
   */
  static computeSubmissionHash(payload: SubmissionHashPayload): string {
    const normalized: Record<string, any> = {
      chkId: String(payload.chkId),
      checkableType: String(payload.checkableType),
      checkableId: String(payload.checkableId),
      documentId: payload.documentId || null,
      entryBy: String(payload.entryBy),
      respondentContext: canonicalize(payload.respondentContext || null),
      userInput: canonicalize(payload.userInput || null),
    }

    if (payload.timestamp !== undefined && payload.timestamp !== null) {
      normalized.timestamp =
        payload.timestamp instanceof Date
          ? payload.timestamp.toISOString()
          : payload.timestamp
    }

    const canonicalJson = JSON.stringify(canonicalize(normalized))
    return crypto.createHash('sha256').update(canonicalJson).digest('hex')
  }

  /**
   * Validates a checklist submission against its SHA-256 cryptographic seal using constant-time comparison.
   */
  static verifySubmissionHash(submission: VerifySubmissionPayload): boolean {
    const userInput =
      submission.userInput !== undefined ? submission.userInput : submission.user_input
    const respondentContext =
      submission.respondentContext !== undefined
        ? submission.respondentContext
        : submission.respondent_context

    const providedHash =
      submission.submissionHash ||
      submission.submission_hash ||
      userInput?.submission_hash ||
      userInput?.submissionHash

    if (!providedHash || typeof providedHash !== 'string' || providedHash.length !== 64) {
      return false
    }

    const chkId =
      submission.chkId || submission.chk_id || submission.requirement_id || ''
    const checkableType =
      submission.checkableType || submission.checkable_type || ''
    const checkableId =
      submission.checkableId || submission.checkable_id || ''
    const documentId =
      submission.documentId !== undefined ? submission.documentId : submission.document_id
    const entryBy =
      submission.entryBy || submission.entry_by || ''

    // Recompute with timestamp if present
    const expectedHashWithTs = this.computeSubmissionHash({
      chkId,
      checkableType,
      checkableId,
      documentId,
      userInput,
      respondentContext,
      entryBy,
      timestamp: submission.timestamp,
    })

    let matched = false
    try {
      const a = Buffer.from(expectedHashWithTs, 'hex')
      const b = Buffer.from(providedHash, 'hex')
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        matched = true
      }
    } catch {}

    if (!matched && submission.timestamp !== undefined) {
      // Fallback check: payload might have been hashed without timestamp
      const expectedHashWithoutTs = this.computeSubmissionHash({
        chkId,
        checkableType,
        checkableId,
        documentId,
        userInput,
        respondentContext,
        entryBy,
      })
      try {
        const a = Buffer.from(expectedHashWithoutTs, 'hex')
        const b = Buffer.from(providedHash, 'hex')
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          matched = true
        }
      } catch {}
    }

    return matched
  }
}

