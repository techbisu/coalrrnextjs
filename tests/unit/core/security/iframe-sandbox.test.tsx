import { describe, it, expect } from 'vitest'
import React from 'react'
import { render } from '@testing-library/react'
import {
  DOCUMENT_PREVIEW_IFRAME_SANDBOX,
  UNTRUSTED_HTML_IFRAME_SANDBOX,
  securityConfig,
} from '@/core/config/security.config'
import { FilePreview } from '@/modules/file-management/components/FilePreview'

describe('Iframe Sandboxing & Security Controls', () => {
  describe('DOCUMENT_PREVIEW_IFRAME_SANDBOX configuration', () => {
    it('is undefined by default so that Chromium native PDF viewer plugins are not blocked', () => {
      expect(DOCUMENT_PREVIEW_IFRAME_SANDBOX).toBeUndefined()
      expect(securityConfig.headers.iframeSandbox).toBeUndefined()
    })

    it('UNTRUSTED_HTML_IFRAME_SANDBOX restricts high-risk sandbox privileges', () => {
      const sandboxTokens = UNTRUSTED_HTML_IFRAME_SANDBOX.split(' ')

      // Necessary controls for arbitrary HTML rendering
      expect(sandboxTokens).toContain('allow-scripts')
      expect(sandboxTokens).toContain('allow-same-origin')
      expect(sandboxTokens).toContain('allow-popups')

      // Dangerous tokens that must NOT be granted
      expect(sandboxTokens).not.toContain('allow-top-navigation')
      expect(sandboxTokens).not.toContain('allow-top-navigation-by-user-activation')
      expect(sandboxTokens).not.toContain('allow-modals')
      expect(sandboxTokens).not.toContain('allow-pointer-lock')
    })
  })

  describe('FilePreview component iframe sandboxing', () => {
    it('omits sandbox attribute on native PDF preview iframes to prevent Chrome "blocked by Chrome" error', () => {
      render(
        <FilePreview
          file_id="test-doc-123"
          mime_type="application/pdf"
          original_name="test-document.pdf"
        />
      )

      const iframe = document.querySelector('iframe')
      expect(iframe).toBeDefined()
      expect(iframe).not.toBeNull()
      // In React, an undefined sandbox prop means the attribute is omitted from the DOM element
      expect(iframe?.getAttribute('sandbox')).toBeNull()
      expect(iframe?.getAttribute('title')).toBe('test-document.pdf')
      expect(iframe?.getAttribute('src')).toContain('/api/files/test-doc-123/download')
    })

    it('honors custom sandbox attribute when explicitly provided by caller', () => {
      render(
        <FilePreview
          file_id="test-untrusted-doc"
          mime_type="application/pdf"
          original_name="untrusted.pdf"
          sandbox={UNTRUSTED_HTML_IFRAME_SANDBOX}
        />
      )

      const iframe = document.querySelector('iframe')
      expect(iframe).toBeDefined()
      expect(iframe?.getAttribute('sandbox')).toBe(UNTRUSTED_HTML_IFRAME_SANDBOX)
    })
  })
})
