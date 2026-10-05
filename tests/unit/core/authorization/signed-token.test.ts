import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  signFileDownloadToken,
  verifyAndScopeDownloadToken,
  getFileTokenSecret,
} from '@/core/authorization/utils/signed-token';
import { UrlSecurityService } from '@/lib/url/UrlSecurityService';

describe('Signed Token Security & Scoped Authorization (signed-token.ts)', () => {
  const secret = 'test-secret-key-at-least-32-chars-long!';

  describe('1. Cryptographic Signature Generation & Verification', () => {
    it('signs and verifies a standard compact token (payload.signature)', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          exp: Date.now() + 60000,
        },
        secret
      );

      expect(token).toContain('.');
      const [payloadB64, sig] = token.split('.');
      expect(payloadB64).toBeDefined();
      expect(sig).toBeDefined();

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(true);
      expect(result.payload?.fileId).toBe('file-101');
    });

    it('rejects token when signature has been modified/tampered', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          exp: Date.now() + 60000,
        },
        secret
      );
      const [payloadB64] = token.split('.');
      const tamperedToken = `${payloadB64}.invalid-signature-value`;

      const result = verifyAndScopeDownloadToken(tamperedToken, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Invalid or tampered token signature');
    });

    it('verifies standard 3-part JWT format (header.payload.signature)', () => {
      const hdr = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const payloadObj = { fileId: 'file-101', exp: Date.now() + 60000 };
      const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
      const sig = crypto
        .createHmac('sha256', secret)
        .update(`${hdr}.${payloadB64}`)
        .digest('base64url');
      const jwt = `${hdr}.${payloadB64}.${sig}`;

      const result = verifyAndScopeDownloadToken(jwt, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(true);
      expect(result.payload?.fileId).toBe('file-101');
    });

    it('verifies AES-256-GCM encrypted tokens via UrlSecurityService', () => {
      const encrypted = UrlSecurityService.encrypt(
        JSON.stringify({
          fileId: 'file-101',
          exp: Date.now() + 60000,
        })
      );

      const result = verifyAndScopeDownloadToken(encrypted, { requestedFileId: 'file-101' });
      expect(result.valid).toBe(true);
      expect(result.payload?.fileId).toBe('file-101');
    });

    it('rejects unsigned base64 token', () => {
      const unsigned = Buffer.from(
        JSON.stringify({
          fileId: 'file-101',
          exp: Date.now() + 60000,
        })
      ).toString('base64');

      const result = verifyAndScopeDownloadToken(unsigned, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Unsigned or invalid token');
    });

    it('rejects malformed token string', () => {
      const result = verifyAndScopeDownloadToken('invalid-token-!@#$%', { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(400);
    });
  });

  describe('2. Time-Based Validation (exp, nbf)', () => {
    it('rejects expired token', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          exp: Date.now() - 5000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toBe('Token Expired');
    });

    it('rejects token with future not-before (nbf)', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          exp: Date.now() + 60000,
          nbf: Date.now() + 30000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Token not yet active');
    });
  });

  describe('3. Resource Scoping (fileId)', () => {
    it('accepts token with exact requestedFileId match', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(true);
    });

    it('accepts token when requestedFileId is in allowedFileIds array', () => {
      const token = signFileDownloadToken(
        {
          allowedFileIds: ['file-101', 'file-102', 'file-103'],
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-102' }, secret);
      expect(result.valid).toBe(true);
    });

    it('accepts token with wildcard scope "*"', () => {
      const token = signFileDownloadToken(
        {
          scope: '*',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-999' }, secret);
      expect(result.valid).toBe(true);
    });

    it('rejects token when requestedFileId does not match token fileId', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-202',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('not authorized for requested file');
    });

    it('rejects token missing fileId resource scope', () => {
      const token = signFileDownloadToken(
        {
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101' }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('missing fileId resource scope');
    });
  });

  describe('4. Action Scoping (download vs preview)', () => {
    it('rejects direct download when action is restricted to preview', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          action: 'preview',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101', isPreview: false }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('only permits file preview, not direct download');
    });

    it('permits preview when action is restricted to preview and isPreview is true', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          action: 'preview',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101', isPreview: true }, secret);
      expect(result.valid).toBe(true);
    });

    it('rejects preview when allowedActions only allows download', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          allowedActions: ['download'],
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(token, { requestedFileId: 'file-101', isPreview: true }, secret);
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('does not authorize file preview');
    });
  });

  describe('5. Format Scoping (allowedFormats, allowRawDocx)', () => {
    it('rejects raw DOCX download when allowRawDocx is false', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          allowRawDocx: false,
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(
        token,
        { requestedFileId: 'file-101', isRequestingRawDocx: true },
        secret
      );
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Token policy disallows downloading raw DOCX files');
    });

    it('rejects raw DOCX download when allowedFormats only contains pdf', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          allowedFormats: ['pdf'],
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(
        token,
        { requestedFileId: 'file-101', isRequestingRawDocx: true },
        secret
      );
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('does not authorize downloading DOCX format');
    });

    it('permits raw DOCX download when allowedFormats includes docx', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          allowedFormats: ['docx', 'pdf'],
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(
        token,
        { requestedFileId: 'file-101', isRequestingRawDocx: true },
        secret
      );
      expect(result.valid).toBe(true);
    });
  });

  describe('6. Issuer & Audience Verification', () => {
    it('rejects token with mismatched issuer', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          iss: 'untrusted-issuer',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(
        token,
        { requestedFileId: 'file-101', expectedIssuer: 'coalrr-portal' },
        secret
      );
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Invalid token issuer');
    });

    it('rejects token with mismatched audience', () => {
      const token = signFileDownloadToken(
        {
          fileId: 'file-101',
          aud: 'wrong-audience',
          exp: Date.now() + 60000,
        },
        secret
      );

      const result = verifyAndScopeDownloadToken(
        token,
        { requestedFileId: 'file-101', expectedAudience: 'coalrr-clients' },
        secret
      );
      expect(result.valid).toBe(false);
      expect(result.status).toBe(403);
      expect(result.error).toContain('Invalid token audience');
    });
  });
});
