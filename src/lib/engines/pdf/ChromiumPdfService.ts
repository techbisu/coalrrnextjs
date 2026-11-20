import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export interface ChromiumPdfOptions {
  timeoutMs?: number;
  landscape?: boolean;
  printBackground?: boolean;
  margins?: 'none' | 'default' | 'minimum';
  scale?: number;
}

/**
 * Concurrency limiter to prevent CPU/memory exhaustion when executing Chromium.
 */
class Semaphore {
  private current = 0;
  private queue: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async acquire(): Promise<() => void> {
    if (this.current < this.max) {
      this.current++;
      return () => this.release();
    }

    return new Promise<() => void>((resolve) => {
      this.queue.push(() => {
        resolve(() => this.release());
      });
    });
  }

  private release(): void {
    const next = this.queue.shift();
    if (next) {
      next();
    } else {
      this.current--;
    }
  }
}

export class ChromiumPdfService {
  private static readonly limiter = new Semaphore(3);

  /**
   * Resolves the authoritative Chromium/Chrome/Edge executable path across platforms.
   */
  public static resolveBinaryPath(): string | null {
    const envPath = process.env.CHROME_PATH || process.env.CHROMIUM_PATH;
    if (envPath && existsSync(envPath)) {
      return envPath;
    }

    const candidatePaths: string[] = [];
    if (process.platform === 'win32') {
      const username = process.env.USERNAME || '';
      candidatePaths.push(
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        ...(username ? [
          `C:\\Users\\${username}\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe`,
          `C:\\Users\\${username}\\AppData\\Local\\Microsoft\\Edge\\Application\\msedge.exe`,
        ] : [])
      );
    } else if (process.platform === 'darwin') {
      candidatePaths.push(
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium'
      );
    } else {
      candidatePaths.push(
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium'
      );
    }

    for (const candidate of candidatePaths) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  /**
   * Renders an HTML string into an official PDF buffer using headless Chromium.
   * @param html Full HTML document string including inline CSS and assets
   * @param options Rendering configuration options
   * @returns Binary PDF Buffer
   */
  public static async renderHtmlToPdf(html: string, options?: ChromiumPdfOptions): Promise<Buffer> {
    if (!html || html.trim().length === 0) {
      throw new Error('[ChromiumPdfService] Cannot render empty HTML to PDF');
    }

    const binaryPath = this.resolveBinaryPath();
    if (!binaryPath) {
      throw new Error(
        '[ChromiumPdfService] Chromium/Chrome/Edge executable not found on system. Set CHROME_PATH or install Google Chrome/Edge.'
      );
    }

    const timeoutMs = options?.timeoutMs ?? 30000;
    const release = await this.limiter.acquire();

    const runId = randomUUID();
    const tempDir = path.join(os.tmpdir(), 'coalrr-chromium', runId);
    mkdirSync(tempDir, { recursive: true });

    const inputHtmlPath = path.join(tempDir, 'document.html');
    const outputPdfPath = path.join(tempDir, 'output.pdf');

    writeFileSync(inputHtmlPath, html, 'utf8');

    try {
      await new Promise<void>((resolve, reject) => {
        let isSettled = false;

        const args = [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--run-all-compositor-stages-before-draw',
          '--no-pdf-header-footer',
          `--print-to-pdf=${outputPdfPath}`,
          inputHtmlPath,
        ];

        const proc = spawn(binaryPath, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        const timer = setTimeout(() => {
          if (!isSettled) {
            isSettled = true;
            try {
              proc.kill('SIGKILL');
            } catch {}
            reject(new Error(`[ChromiumPdfService] PDF rendering timed out after ${timeoutMs}ms`));
          }
        }, timeoutMs);

        let stderr = '';
        proc.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });

        proc.on('error', (err) => {
          if (!isSettled) {
            isSettled = true;
            clearTimeout(timer);
            reject(new Error(`[ChromiumPdfService] Failed to spawn Chromium: ${err.message}`));
          }
        });

        proc.on('close', (code) => {
          if (!isSettled) {
            isSettled = true;
            clearTimeout(timer);
            if (code === 0 && existsSync(outputPdfPath)) {
              resolve();
            } else {
              reject(
                new Error(
                  `[ChromiumPdfService] Chromium exited with code ${code}. Error: ${stderr || 'Unknown execution error'}`
                )
              );
            }
          }
        });
      });

      const pdfBytes = readFileSync(outputPdfPath);
      return Buffer.from(pdfBytes);
    } finally {
      release();
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn(`[ChromiumPdfService] Non-fatal temp dir cleanup warning for ${tempDir}:`, cleanupErr);
      }
    }
  }
}
