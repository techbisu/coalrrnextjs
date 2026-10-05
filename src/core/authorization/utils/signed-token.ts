import crypto from 'crypto';
import { UrlSecurityService } from '@/lib/url/UrlSecurityService';

export interface FileDownloadTokenPayload {
  userId?: string;
  user_id?: string;
  sub?: string;
  userName?: string;
  user_name?: string;
  name?: string;
  user?: {
    id?: string;
    name?: string;
    roles?: string[];
    permissions?: string[];
    allowRawDocx?: boolean;
  };
  roles?: string[];
  permissions?: string[];
  perms?: string[];

  // Resource scoping
  fileId?: string;
  file_id?: string;
  allowedFileIds?: string[];

  // Action scoping
  action?: string;
  actions?: string[];
  allowedActions?: string[];
  scope?: string;

  // Format scoping
  format?: string;
  formats?: string[];
  allowedFormats?: string[];
  allowRawDocx?: boolean;
  allowDocx?: boolean;
  disallowRawDocx?: boolean;

  // Timestamps & Standard claims
  exp: number;
  iat?: number;
  nbf?: number;
  iss?: string;
  aud?: string;
  sig?: string;
  signature?: string;
}

export interface VerifyTokenOptions {
  requestedFileId?: string;
  isPreview?: boolean;
  isRequestingRawDocx?: boolean;
  requestedFormat?: string;
  expectedIssuer?: string;
  expectedAudience?: string;
}

export interface VerifyTokenResult {
  valid: boolean;
  payload?: FileDownloadTokenPayload;
  error?: string;
  status: 400 | 403;
}

/**
 * Resolves the HMAC signing secret for file download tokens.
 */
export function getFileTokenSecret(): string {
  return (
    process.env.FILE_TOKEN_SECRET ||
    process.env.ENCRYPTION_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.JWT_SECRET ||
    'a_very_secure_32_byte_key_min_32!'
  );
}

/**
 * Generates an HMAC-SHA256 signed file download token in compact Base64URL format (payload.signature).
 */
export function signFileDownloadToken(
  payload: FileDownloadTokenPayload,
  secret?: string
): string {
  const signingSecret = secret || getFileTokenSecret();
  const payloadJson = JSON.stringify(payload);
  const payloadB64 = Buffer.from(payloadJson, 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', signingSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${signature}`;
}

/**
 * Constant-time signature comparison to prevent timing attacks.
 */
function secureCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies token cryptographic signature and enforces scoped authorization claims.
 */
export function verifyAndScopeDownloadToken(
  token: string,
  options?: VerifyTokenOptions,
  secret?: string
): VerifyTokenResult {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Invalid Token', status: 400 };
  }

  const signingSecret = secret || getFileTokenSecret();
  let payload: FileDownloadTokenPayload | null = null;
  let signatureVerified = false;

  // 1. Format A: Compact 2-part signed token (payloadBase64.signature)
  if (token.includes('.') && token.split('.').length === 2) {
    const [payloadB64, sig] = token.split('.');
    try {
      const expectedSig = crypto
        .createHmac('sha256', signingSecret)
        .update(payloadB64)
        .digest('base64url');

      if (!secureCompare(sig, expectedSig)) {
        return { valid: false, error: 'Forbidden: Invalid or tampered token signature', status: 403 };
      }

      const decoded = Buffer.from(payloadB64, 'base64url').toString('utf-8');
      payload = JSON.parse(decoded);
      signatureVerified = true;
    } catch {
      return { valid: false, error: 'Invalid Token', status: 400 };
    }
  }

  // 2. Format B: Standard 3-part JWT (header.payload.signature)
  else if (token.includes('.') && token.split('.').length === 3) {
    const [hdrB64, payloadB64, sig] = token.split('.');
    try {
      const dataToSign = `${hdrB64}.${payloadB64}`;
      const expectedSig = crypto
        .createHmac('sha256', signingSecret)
        .update(dataToSign)
        .digest('base64url');

      if (!secureCompare(sig, expectedSig)) {
        return { valid: false, error: 'Forbidden: Invalid or tampered token signature', status: 403 };
      }

      const decoded = Buffer.from(payloadB64, 'base64url').toString('utf-8');
      payload = JSON.parse(decoded);
      signatureVerified = true;
    } catch {
      return { valid: false, error: 'Invalid Token', status: 400 };
    }
  }

  // 3. Format C: AES-256-GCM encrypted token via UrlSecurityService
  else {
    try {
      const decrypted = UrlSecurityService.decrypt(token);
      payload = JSON.parse(decrypted);
      signatureVerified = true;
    } catch {
      // 4. Format D: Embedded signature in Base64 / Base64url JSON payload
      try {
        let decoded = '';
        try {
          decoded = Buffer.from(token, 'base64').toString('utf-8');
        } catch {
          decoded = Buffer.from(token, 'base64url').toString('utf-8');
        }
        const parsed = JSON.parse(decoded);

        const embeddedSig = parsed.sig || parsed.signature;
        if (embeddedSig && typeof embeddedSig === 'string') {
          const { sig, signature, ...claimsToVerify } = parsed;
          const canonical = JSON.stringify(claimsToVerify);
          const expectedSig = crypto
            .createHmac('sha256', signingSecret)
            .update(canonical)
            .digest('base64url');

          if (secureCompare(embeddedSig, expectedSig)) {
            payload = parsed;
            signatureVerified = true;
          }
        }
      } catch {
        return { valid: false, error: 'Invalid Token', status: 400 };
      }
    }
  }

  // If signature was not verified by any supported cryptographic mechanism, reject
  if (!signatureVerified || !payload) {
    return {
      valid: false,
      error: 'Forbidden: Unsigned or invalid token. Signature verification failed.',
      status: 403,
    };
  }

  // 5. Expiry Check
  let exp = payload.exp;
  if (!exp || typeof exp !== 'number' || isNaN(exp)) {
    return { valid: false, error: 'Forbidden: Token missing expiration claim', status: 403 };
  }
  if (exp < 10000000000) {
    exp = exp * 1000;
  }
  if (exp < Date.now()) {
    return { valid: false, error: 'Token Expired', status: 403 };
  }

  // 6. Not-Before Check
  if (payload.nbf && typeof payload.nbf === 'number') {
    const nbf = payload.nbf < 10000000000 ? payload.nbf * 1000 : payload.nbf;
    if (nbf > Date.now()) {
      return { valid: false, error: 'Forbidden: Token not yet active', status: 403 };
    }
  }

  // 6.5 Optional Audience & Issuer Checks
  if (options?.expectedIssuer && payload.iss && payload.iss !== options.expectedIssuer) {
    return { valid: false, error: 'Forbidden: Invalid token issuer', status: 403 };
  }
  if (options?.expectedAudience && payload.aud && payload.aud !== options.expectedAudience) {
    return { valid: false, error: 'Forbidden: Invalid token audience', status: 403 };
  }

  // 7. Resource Scope (fileId) Enforcement
  if (options?.requestedFileId) {
    const tokenFileId = payload.fileId || payload.file_id;
    const allowedFiles = Array.isArray(payload.allowedFileIds)
      ? payload.allowedFileIds
      : tokenFileId
        ? [tokenFileId]
        : [];

    const hasWildcardFileScope = payload.scope === '*' || payload.scope === 'all_files';

    if (!hasWildcardFileScope) {
      if (allowedFiles.length === 0) {
        return {
          valid: false,
          error: 'Forbidden: Token is missing fileId resource scope',
          status: 403,
        };
      }
      if (!allowedFiles.includes(options.requestedFileId)) {
        return {
          valid: false,
          error: 'Forbidden: Token is not authorized for requested file',
          status: 403,
        };
      }
    }
  }

  // 8. Action Scope Enforcement (download vs preview)
  if (options) {
    const requestedAction = options.isPreview ? 'preview' : 'download';
    const allowedActions = Array.isArray(payload.allowedActions)
      ? payload.allowedActions
      : Array.isArray(payload.actions)
        ? payload.actions
        : payload.action
          ? [payload.action]
          : payload.scope === 'preview'
            ? ['preview']
            : payload.scope === 'download'
              ? ['download']
              : [];

    if (allowedActions.length > 0 && !allowedActions.includes('*')) {
      if (requestedAction === 'download' && !allowedActions.includes('download') && !allowedActions.includes('read')) {
        return {
          valid: false,
          error: 'Forbidden: Token only permits file preview, not direct download',
          status: 403,
        };
      }
      if (
        requestedAction === 'preview' &&
        !allowedActions.includes('preview') &&
        !allowedActions.includes('read')
      ) {
        return {
          valid: false,
          error: 'Forbidden: Token does not authorize file preview',
          status: 403,
        };
      }
    }
  }

  // 9. Format Scope Enforcement
  if (options?.requestedFormat) {
    const reqFmt = options.requestedFormat.toLowerCase().replace(/^\./, '');
    const allowedFormats = Array.isArray(payload.allowedFormats)
      ? payload.allowedFormats.map((f) => f.toLowerCase().replace(/^\./, ''))
      : Array.isArray(payload.formats)
        ? payload.formats.map((f) => f.toLowerCase().replace(/^\./, ''))
        : payload.format
          ? [payload.format.toLowerCase().replace(/^\./, '')]
          : null;

    if (allowedFormats && !allowedFormats.includes('*') && !allowedFormats.includes(reqFmt)) {
      return {
        valid: false,
        error: `Forbidden: Token does not authorize '${reqFmt}' format`,
        status: 403,
      };
    }
  }

  if (options?.isRequestingRawDocx) {
    if (payload.allowRawDocx === false || payload.disallowRawDocx === true) {
      return {
        valid: false,
        error: 'Forbidden: Token policy disallows downloading raw DOCX files.',
        status: 403,
      };
    }

    const allowedFormats = Array.isArray(payload.allowedFormats)
      ? payload.allowedFormats.map((f) => f.toLowerCase().replace(/^\./, ''))
      : Array.isArray(payload.formats)
        ? payload.formats.map((f) => f.toLowerCase().replace(/^\./, ''))
        : payload.format
          ? [payload.format.toLowerCase().replace(/^\./, '')]
          : null;

    if (allowedFormats && !allowedFormats.includes('*') && !allowedFormats.includes('docx') && !allowedFormats.includes('raw')) {
      return {
        valid: false,
        error: 'Forbidden: Token does not authorize downloading DOCX format',
        status: 403,
      };
    }
  }

  return { valid: true, payload, status: 403 };
}
