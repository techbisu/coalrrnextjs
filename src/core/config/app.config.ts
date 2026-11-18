/**
 * App Configuration — application-wide defaults, identity, and network host controls.
 * Adheres to config-management.md: module-wise typed configuration.
 */

export const appConfig = {
  name: 'COALRR',
  version: '0.2.0',
  defaultLocale: 'en',
  timezone: 'Asia/Kolkata',

  /**
   * Allowed hostnames for edge Host Header validation to prevent Host Header Poisoning.
   * Default includes localhost and 127.0.0.1 variants.
   * Override in production with ALLOWED_HOSTS (space-separated) or APP_HOST.
   */
  allowedHosts: [
    ...(process.env.ALLOWED_HOSTS
      ? process.env.ALLOWED_HOSTS.split(' ').filter(Boolean)
      : [
          'localhost',
          '127.0.0.1',
          'localhost:3000',
          '127.0.0.1:3000',
          ...(process.env.APP_HOST ? [process.env.APP_HOST] : []),
        ]),
    ...(process.env.ALLOW_NGROK === 'true'
      ? ['*.ngrok-free.app', '*.ngrok.io', '*.ngrok-free.dev']
      : []),
  ],
} as const
