/**
 * File Preview Configuration
 *
 * Centralizes preview load timeout and supported document MIME types.
 */
export const filePreviewConfig = {
  loadTimeoutMs: 8000,
  documentMimeTypes: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ] as readonly string[],
} as const;
