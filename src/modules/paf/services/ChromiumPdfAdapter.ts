import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export interface ChromiumPdfOptions {
  landscape?: boolean
  noHeaderFooter?: boolean
  timeoutMs?: number
}

/**
 * Enterprise Headless Chromium PDF Adapter for COALRR.
 *
 * Utilizes the modern Blink rendering engine (Google Chrome / Microsoft Edge) with:
 * - Native OpenType Complex Text Layout (HarfBuzz) for 100% accurate Indic scripts (Hindi, Bengali, Tamil, etc.).
 * - Full HTML5, CSS3, Flexbox, SVG, and high-DPI canvas fidelity.
 * - Millimeter-precise ISO CR-80 physical dimensions for statutory dockets and identity cards.
 */
export class ChromiumPdfAdapter {
  private static cachedBinaryPath: string | null | undefined = undefined

  /**
   * Resolves the authoritative Headless Chromium executable path.
   * Checks standard installation paths across Windows and Linux.
   */
  public static resolveBinaryPath(): string | null {
    if (this.cachedBinaryPath !== undefined) {
      return this.cachedBinaryPath
    }

    const envPath =
      process.env.CHROMIUM_PATH ||
      process.env.CHROME_PATH ||
      process.env.EDGE_PATH

    if (envPath && existsSync(envPath)) {
      this.cachedBinaryPath = envPath
      return envPath
    }

    const candidates: string[] = []
    if (process.platform === 'win32') {
      candidates.push(
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
      )
    } else {
      candidates.push(
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium'
      )
    }

    for (const p of candidates) {
      if (existsSync(p)) {
        this.cachedBinaryPath = p
        return p
      }
    }

    this.cachedBinaryPath = null
    return null
  }

  /**
   * Returns true if a Headless Chromium executable is available on the host machine.
   */
  public static isAvailable(): boolean {
    return this.resolveBinaryPath() !== null
  }

  /**
   * Converts an HTML string into a pixel-perfect PDF binary buffer using modern Headless Chromium.
   */
  public static async convertHtmlToPdf(
    htmlContent: string,
    options: ChromiumPdfOptions = {}
  ): Promise<Uint8Array> {
    const binaryPath = this.resolveBinaryPath()
    if (!binaryPath) {
      throw new Error('Headless Chromium (Chrome/Edge) binary not found on this system')
    }

    const tmpDir = os.tmpdir()
    const runId = randomUUID()
    const inputHtmlPath = path.join(tmpDir, `paf-card-${runId}.html`)
    const outputPdfPath = path.join(tmpDir, `paf-card-${runId}.pdf`)

    try {
      writeFileSync(inputHtmlPath, htmlContent, { encoding: 'utf-8' })

      const fileUri = 'file:///' + inputHtmlPath.replace(/\\/g, '/')
      const args: string[] = [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--run-all-compositor-stages-before-draw',
      ]

      if (options.noHeaderFooter !== false) {
        args.push('--no-pdf-header-footer')
      }

      args.push(`--print-to-pdf=${outputPdfPath}`, fileUri)

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          try {
            child.kill()
          } catch {}
          reject(
            new Error(
              `Chromium PDF rendering timed out after ${options.timeoutMs ?? 30000}ms`
            )
          )
        }, options.timeoutMs ?? 30000)

        const child = spawn(binaryPath, args, { windowsHide: true })
        let stderrData = ''

        child.stderr?.on('data', (chunk) => {
          stderrData += chunk.toString()
        })

        child.on('error', (err) => {
          clearTimeout(timeout)
          reject(new Error(`Failed to execute Chromium: ${err.message}`))
        })

        child.on('close', (code) => {
          clearTimeout(timeout)
          if (existsSync(outputPdfPath)) {
            resolve()
          } else {
            reject(
              new Error(
                `Chromium exited with code ${code}. Stderr: ${stderrData}`
              )
            )
          }
        })
      })

      if (!existsSync(outputPdfPath)) {
        throw new Error('Chromium did not produce an output PDF file')
      }

      const pdfBuffer = readFileSync(outputPdfPath)
      return new Uint8Array(pdfBuffer)
    } finally {
      try {
        if (existsSync(inputHtmlPath)) rmSync(inputHtmlPath, { force: true })
      } catch {}
      try {
        if (existsSync(outputPdfPath)) rmSync(outputPdfPath, { force: true })
      } catch {}
    }
  }
}
