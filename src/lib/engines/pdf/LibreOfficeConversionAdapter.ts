import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { IPdfConversionAdapter, PdfConversionOptions } from './IPdfConversionAdapter';

/**
 * Concurrency limiter to prevent CPU/memory exhaustion when executing LibreOffice.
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

export class LibreOfficeConversionAdapter implements IPdfConversionAdapter {
  private static readonly limiter = new Semaphore(2);

  /**
   * Resolves the authoritative soffice executable path.
   * Fails loud per BR-21 if no valid binary exists.
   */
  public resolveBinaryPath(): string {
    const envPath = process.env.LIBREOFFICE_PATH;
    if (envPath && existsSync(envPath)) {
      return envPath;
    }

    const candidatePaths: string[] = [];
    if (process.platform === 'win32') {
      candidatePaths.push(
        'C:\\Program Files\\LibreOffice\\program\\soffice.com',
        'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
        'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.com',
        'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
      );
    } else if (process.platform === 'darwin') {
      candidatePaths.push('/Applications/LibreOffice.app/Contents/MacOS/soffice');
    } else {
      candidatePaths.push(
        '/usr/bin/soffice',
        '/usr/local/bin/soffice',
        '/usr/bin/libreoffice',
        '/usr/lib/libreoffice/program/soffice'
      );
    }

    for (const candidate of candidatePaths) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }

    throw new Error(
      `[LibreOfficeConversionAdapter] LibreOffice executable not found. Checked: ${
        envPath ? `LIBREOFFICE_PATH=${envPath}, ` : ''
      }${candidatePaths.join(', ')}. Please install LibreOffice or set the LIBREOFFICE_PATH environment variable.`
    );
  }

  async convert(docxBuffer: Buffer, options?: PdfConversionOptions): Promise<Buffer> {
    if (!docxBuffer || docxBuffer.length === 0) {
      throw new Error('[LibreOfficeConversionAdapter] Cannot convert empty DOCX buffer');
    }

    const binaryPath = this.resolveBinaryPath();
    const timeoutMs = options?.timeoutMs ?? 60000;

    const release = await LibreOfficeConversionAdapter.limiter.acquire();

    const runId = randomUUID();
    const tempDir = path.join(os.tmpdir(), 'coalrr-soffice', runId);
    const profileDir = path.join(tempDir, 'profile');
    const workDir = path.join(tempDir, 'work');

    try {
      mkdirSync(profileDir, { recursive: true });
      mkdirSync(workDir, { recursive: true });

      const inputDocxPath = path.join(workDir, 'document.docx');
      const expectedPdfPath = path.join(workDir, 'document.pdf');

      writeFileSync(inputDocxPath, docxBuffer);

      // Construct file URI for isolated user installation with proper URL encoding
      let profileUri: string;
      if (process.platform === 'win32') {
        const normalized = profileDir.replace(/\\/g, '/');
        profileUri = `file:///${encodeURI(normalized)}`;
      } else {
        profileUri = `file://${encodeURI(profileDir)}`;
      }

      const args = [
        `-env:UserInstallation=${profileUri}`,
        '--headless',
        '--invisible',
        '--nologo',
        '--nofirststartwizard',
        '--norestore',
        '--nolockcheck',
        '--convert-to',
        'pdf',
        '--outdir',
        workDir,
        inputDocxPath,
      ];

      await new Promise<void>((resolve, reject) => {
        let stderrData = '';
        let stdoutData = '';

        const proc = spawn(binaryPath, args, {
          windowsHide: true,
        });

        const killProcess = () => {
          try {
            if (process.platform === 'win32' && proc.pid) {
              execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
            } else {
              proc.kill('SIGKILL');
            }
          } catch {}
        };

        const timer = setTimeout(() => {
          killProcess();
          reject(new Error(`[LibreOfficeConversionAdapter] Conversion timed out after ${timeoutMs}ms`));
        }, timeoutMs);

        proc.stdout?.on('data', (chunk) => {
          stdoutData += chunk.toString();
        });

        proc.stderr?.on('data', (chunk) => {
          stderrData += chunk.toString();
        });

        proc.on('error', (err) => {
          clearTimeout(timer);
          killProcess();
          reject(new Error(`[LibreOfficeConversionAdapter] Process spawn error: ${err.message}`));
        });

        proc.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) {
            resolve();
          } else {
            reject(
              new Error(
                `[LibreOfficeConversionAdapter] soffice exited with code ${code}. Stderr: ${stderrData} Stdout: ${stdoutData}`
              )
            );
          }
        });
      });

      if (!existsSync(expectedPdfPath)) {
        throw new Error(
          `[LibreOfficeConversionAdapter] Expected output PDF not found at ${expectedPdfPath}`
        );
      }

      const pdfBuffer = readFileSync(expectedPdfPath);
      return pdfBuffer;
    } finally {
      try {
        if (existsSync(tempDir)) {
          rmSync(tempDir, { recursive: true, force: true });
        }
      } catch (cleanupErr: any) {
        console.warn('[LibreOfficeConversionAdapter] Warning: temp dir cleanup failed:', cleanupErr.message);
      }
      release();
    }
  }
}
