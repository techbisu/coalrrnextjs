import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export interface WkhtmltopdfOptions {
  pageSize?: string
  orientation?: 'Portrait' | 'Landscape'
  marginTop?: string
  marginBottom?: string
  marginLeft?: string
  marginRight?: string
  enableLocalFileAccess?: boolean
}

export class WkhtmltopdfAdapter {
  private static cachedBinaryPath: string | null | undefined = undefined
  private static engineType: 'chrome' | 'wkhtmltopdf' | null = null

  /**
   * Resolves the authoritative PDF rendering binary.
   * Prioritizes modern Chromium / Google Chrome / Microsoft Edge for 100% full UTF-8
   * and complex Indic script shaping (Hindi, Bengali, Marathi, etc.), falling back to
   * wkhtmltopdf if Chrome is not installed.
   */
  public static resolveBinaryPath(): string | null {
    if (this.cachedBinaryPath !== undefined) {
      return this.cachedBinaryPath
    }

    const envPath =
      process.env.CHROMIUM_PATH ||
      process.env.CHROME_PATH ||
      process.env.WKHTMLTOPDF_PATH

    if (envPath && existsSync(envPath)) {
      this.cachedBinaryPath = envPath
      this.engineType = envPath.toLowerCase().includes('wkhtmltopdf') ? 'wkhtmltopdf' : 'chrome'
      return envPath
    }

    // 1. High-fidelity Chromium engines (Chrome / Edge) with full HarfBuzz CTL
    const chromiumCandidates: string[] = []
    if (process.platform === 'win32') {
      chromiumCandidates.push(
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
      )
    } else {
      chromiumCandidates.push(
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium'
      )
    }

    for (const p of chromiumCandidates) {
      if (existsSync(p)) {
        this.cachedBinaryPath = p
        this.engineType = 'chrome'
        return p
      }
    }

    // 2. Legacy wkhtmltopdf fallback
    const wkCandidates: string[] = []
    if (process.platform === 'win32') {
      wkCandidates.push(
        'C:\\Program Files\\wkhtmltopdf\\bin\\wkhtmltopdf.exe',
        'C:\\Program Files (x86)\\wkhtmltopdf\\bin\\wkhtmltopdf.exe'
      )
    } else {
      wkCandidates.push(
        '/usr/local/bin/wkhtmltopdf',
        '/usr/bin/wkhtmltopdf',
        '/opt/bin/wkhtmltopdf'
      )
    }

    for (const p of wkCandidates) {
      if (existsSync(p)) {
        this.cachedBinaryPath = p
        this.engineType = 'wkhtmltopdf'
        return p
      }
    }

    this.cachedBinaryPath = null
    this.engineType = null
    return null
  }

  /**
   * Returns true if a supported PDF conversion engine is available on the host machine.
   */
  public static isAvailable(): boolean {
    return this.resolveBinaryPath() !== null
  }

  /**
   * Converts an HTML string into an official high-resolution statutory PDF document.
   */
  public static async convertHtmlToPdf(
    htmlContent: string,
    options: WkhtmltopdfOptions = {}
  ): Promise<Uint8Array> {
    const binaryPath = this.resolveBinaryPath()
    if (!binaryPath) {
      throw new Error('No PDF conversion binary found on this system')
    }

    const tmpDir = os.tmpdir()
    const runId = randomUUID()
    const inputHtmlPath = path.join(tmpDir, `paf-card-${runId}.html`)
    const outputPdfPath = path.join(tmpDir, `paf-card-${runId}.pdf`)

    try {
      // Write full UTF-8 HTML to temp file
      writeFileSync(inputHtmlPath, htmlContent, { encoding: 'utf-8' })

      let args: string[]
      if (this.engineType === 'chrome') {
        const fileUri = 'file:///' + inputHtmlPath.replace(/\\/g, '/')
        args = [
          '--headless=new',
          '--no-sandbox',
          '--disable-gpu',
          '--no-pdf-header-footer',
          `--print-to-pdf=${outputPdfPath}`,
          fileUri,
        ]
      } else {
        args = [
          '--page-size',
          options.pageSize || 'A4',
          '--orientation',
          options.orientation || 'Portrait',
          '--margin-top',
          options.marginTop || '6mm',
          '--margin-bottom',
          options.marginBottom || '6mm',
          '--margin-left',
          options.marginLeft || '6mm',
          '--margin-right',
          options.marginRight || '6mm',
          '--encoding',
          'UTF-8',
          '--print-media-type',
          '--disable-smart-shrinking',
          '--enable-local-file-access',
          inputHtmlPath,
          outputPdfPath,
        ]
      }

      await new Promise<void>((resolve, reject) => {
        const child = spawn(binaryPath, args, { windowsHide: true })
        let stderrData = ''

        child.stderr?.on('data', (chunk) => {
          stderrData += chunk.toString()
        })

        child.on('error', (err) => {
          reject(new Error(`Failed to execute ${binaryPath}: ${err.message}`))
        })

        child.on('close', (code) => {
          if (existsSync(outputPdfPath)) {
            resolve()
          } else {
            reject(
              new Error(
                `PDF renderer exited with code ${code}. Stderr: ${stderrData}`
              )
            )
          }
        })
      })

      if (!existsSync(outputPdfPath)) {
        throw new Error('PDF renderer did not produce an output PDF file')
      }

      const pdfBuffer = readFileSync(outputPdfPath)
      return new Uint8Array(pdfBuffer)
    } finally {
      // Guaranteed cleanup of temp files
      try {
        if (existsSync(inputHtmlPath)) rmSync(inputHtmlPath, { force: true })
      } catch {}
      try {
        if (existsSync(outputPdfPath)) rmSync(outputPdfPath, { force: true })
      } catch {}
    }
  }
}
