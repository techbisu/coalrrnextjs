import { createHash } from 'node:crypto';

/**
 * Deterministically serializes any JavaScript object or primitive into a canonical JSON string
 * with recursively sorted object keys.
 */
export function canonicalizeJson(obj: any): string {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalizeJson).join(',') + ']';
  }
  const keys = Object.keys(obj).sort();
  const pairs = keys.map((key) => `${JSON.stringify(key)}:${canonicalizeJson(obj[key])}`);
  return '{' + pairs.join(',') + '}';
}

export interface DocumentFingerprintCalculationInput {
  templateCode: string;
  templateVerHash: string;
  formData: any;
  signatureData: any;
  reviewData: any;
  status: string;
  resolverPayloadHash: string;
}

export class DocumentFingerprintService {
  /** Computes SHA-256 hex digest of a UTF-8 string. */
  static sha256(content: string): string {
    return createHash('sha256').update(content, 'utf8').digest('hex');
  }

  /** Deterministically serializes values with sorted keys. */
  static canonicalize(obj: any): string {
    return canonicalizeJson(obj);
  }

  /** Derives a deterministic version hash for the document template. */
  static computeTemplateVersionHash(template: {
    template_code: string;
    storage_path?: string | null;
    updt_ts?: Date | string | number | null;
    entry_ts?: Date | string | number | null;
    template_id?: string | null;
  }): string {
    const raw = [
      template.template_code,
      template.storage_path || '',
      template.template_id || '',
      String(template.updt_ts || template.entry_ts || '0'),
    ].join('::');
    return this.sha256(raw);
  }

  /** Computes SHA-256 digest of resolved data fields & tables. */
  static computeResolverPayloadHash(resolvedData: {
    fields?: Record<string, any>;
    tables?: Record<string, any[]>;
  }): string {
    return this.sha256(this.canonicalize(resolvedData || {}));
  }

  /** Computes the canonical document fingerprint:
   * SHA-256(T_code || T_ver_hash || D_form || S_sigs || R_state || L_status || P_resolver_hash)
   */
  static computeFingerprint(input: DocumentFingerprintCalculationInput): string {
    const parts = [
      input.templateCode,
      input.templateVerHash,
      this.canonicalize(input.formData || {}),
      this.canonicalize(input.signatureData || []),
      this.canonicalize(input.reviewData || []),
      (input.status || 'DRAFT').toUpperCase(),
      input.resolverPayloadHash,
    ];
    return this.sha256(parts.join('||'));
  }

  /** Verifies the stored document fingerprint against a recomputed one.
   * Returns true if the fingerprint is valid (no drift/tampering).
   */
  static verifySignatureIntegrity(storedFingerprint: string, input: DocumentFingerprintCalculationInput): boolean {
    const computed = this.computeFingerprint(input);
    return computed === storedFingerprint;
  }
}
