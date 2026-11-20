import { describe, it, expect } from 'vitest'
import { ChromiumPdfAdapter } from '@/modules/paf/services/ChromiumPdfAdapter'
import { PDFDocument } from 'pdf-lib'

describe('ChromiumPdfAdapter', () => {
  it('detects an available Chromium executable on the host system', () => {
    const isAvailable = ChromiumPdfAdapter.isAvailable()
    expect(isAvailable).toBe(true)

    const binaryPath = ChromiumPdfAdapter.resolveBinaryPath()
    expect(binaryPath).toBeTruthy()
    expect(typeof binaryPath).toBe('string')
  })

  it('renders HTML to a valid PDF document with %PDF-1. magic bytes', async () => {
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <title>Chromium Render Test</title>
</head>
<body>
  <h1>Chromium Headless Render Test</h1>
  <p>Test paragraph for statutory PAF Card verification.</p>
</body>
</html>`

    const pdfBytes = await ChromiumPdfAdapter.convertHtmlToPdf(html, {
      noHeaderFooter: true,
    })

    expect(pdfBytes).toBeInstanceOf(Uint8Array)
    expect(pdfBytes.length).toBeGreaterThan(1000)

    const header = Buffer.from(pdfBytes.subarray(0, 8)).toString('utf-8')
    expect(header).toMatch(/^%PDF-1\./)

    const doc = await PDFDocument.load(pdfBytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  }, 30000)

  it('correctly renders Indic UTF-8 characters (Hindi & Bengali) without throwing errors', async () => {
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <style>
    body { font-family: 'Segoe UI', 'Nirmala UI', sans-serif; }
  </style>
</head>
<body>
  <div>ইস্টার্ন কোলফিল্ডস লিমিটেড (Bengali)</div>
  <div>ईस्टर्न कोलफील्ड्स लिमिटेड (Hindi)</div>
  <div>इस कार्ड के खो जाने की सूचना तुरंत पुलिस और जारी करने वाले प्राधिकरण को दी जानी चाहिए।</div>
</body>
</html>`

    const pdfBytes = await ChromiumPdfAdapter.convertHtmlToPdf(html)
    expect(pdfBytes).toBeInstanceOf(Uint8Array)
    expect(pdfBytes.length).toBeGreaterThan(1000)
  }, 30000)
})
