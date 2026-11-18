import { describe, it, expect } from 'vitest';
import { LibreOfficeConversionAdapter } from '@/lib/engines/pdf/LibreOfficeConversionAdapter';

describe('LibreOfficeConversionAdapter', () => {
  it('throws an error when docxBuffer is empty', async () => {
    const adapter = new LibreOfficeConversionAdapter();
    await expect(adapter.convert(Buffer.from(''))).rejects.toThrow(
      '[LibreOfficeConversionAdapter] Cannot convert empty DOCX buffer'
    );
  });

  it('resolves binary path on Windows preferring soffice.com if present', () => {
    const adapter = new LibreOfficeConversionAdapter();
    const resolved = adapter.resolveBinaryPath();
    expect(resolved).toBeTruthy();
    if (process.platform === 'win32') {
      expect(resolved.toLowerCase()).toMatch(/soffice\.(com|exe)$/);
    }
  });
});
