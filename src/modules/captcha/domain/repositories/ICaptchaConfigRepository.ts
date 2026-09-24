import { captcha_config } from '@/lib/generated/prisma/client';

export interface ICaptchaConfigRepository {
  getConfig(): Promise<captcha_config>;
}
