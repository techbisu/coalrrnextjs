/**
 * IPanVerificationAdapter — Extension Seam (Part C §8)
 *
 * v1: Sandbox stub (format-only validation, officer visual check).
 * Future: NSDL-style external API adapter.
 *
 * Never call the stub directly — always inject via DI.
 */

export type PanVerificationResult = 'VERIFIED' | 'UNVERIFIED' | 'ERROR'

export interface IPanVerificationAdapter {
  /**
   * Verify a PAN hash against an external authority.
   * @param panHash HMAC-SHA256 hash of the normalised PAN
   * @returns 'VERIFIED' | 'UNVERIFIED' | 'ERROR'
   */
  verify(panHash: string): Promise<PanVerificationResult>
}

/** Sandbox stub — always returns UNVERIFIED (officer visual check is the real gate) */
export class PanVerificationAdapterStub implements IPanVerificationAdapter {
  async verify(_panHash: string): Promise<PanVerificationResult> {
    // v1: No external API. Officer visual check (pan_verified flag) is authoritative.
    return 'UNVERIFIED'
  }
}
