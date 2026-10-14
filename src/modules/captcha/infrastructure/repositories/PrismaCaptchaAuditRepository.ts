import { Audit } from '@/core/audit/services/AuditService';
import { ICaptchaAuditRepository } from '../../domain/repositories/ICaptchaAuditRepository';

export class PrismaCaptchaAuditRepository implements ICaptchaAuditRepository {
  async logAudit(action: string, purpose: string, ip_address?: string): Promise<void> {
    try {
      await Audit.logCustomAction({
        activity: `CAPTCHA_${action.toUpperCase()}: ${purpose}`,
        ipAddress: ip_address || 'unknown',
      });
    } catch (e) {
      console.error('[PrismaCaptchaAuditRepository] Failed to write CAPTCHA audit log', e);
    }
  }
}

