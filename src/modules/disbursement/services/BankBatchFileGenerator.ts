/**
 * Bank Batch File Generator (Module 4 / Wave 3 / BR-6).
 *
 * Compiles released disbursement lines into an authoritative banking transaction batch.
 * Conforms to RTGS / NEFT / PFMS banking transmission layouts.
 *
 * Statutory record layout:
 * 1. Line Seq
 * 2. Beneficiary Name
 * 3. Account Number (decrypted plaintext)
 * 4. IFSC Code
 * 5. Amount (2 decimal places Banker's rounded)
 * 6. Transaction Reference
 * 7. Narration (e.g. "CMP/AWD/<OrderNo>")
 *
 * Computes SHA-256 batch hash over all lines for transmission integrity.
 */

import crypto from 'crypto'
import { roundToBankers } from '@/lib/utils/formatters'

export interface BankBatchLineItem {
  line_seq: number
  beneficiary_name: string
  account_number: string
  ifsc_code: string
  amount: number | string
  transaction_reference: string
  narration: string
}

export interface BankBatchFileOutput {
  filename: string
  csv_content: string
  batch_hash: string
  line_count: number
  total_amount: string
  generated_at: number
}

export class BankBatchFileGenerator {
  public static readonly CSV_HEADERS = [
    'Line Seq',
    'Beneficiary Name',
    'Account Number',
    'IFSC Code',
    'Amount',
    'Transaction Reference',
    'Narration',
  ] as const

  /**
   * Escapes a field for standard RFC 4180 CSV compliance.
   */
  private static escapeCsvField(val: string | number): string {
    const str = String(val ?? '')
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  /**
   * Formats a single line item into a CSV row.
   */
  public static formatLineToCsv(line: BankBatchLineItem): string {
    const roundedAmount = roundToBankers(line.amount, 2)
    const normalizedIfsc = (line.ifsc_code || '').toUpperCase().trim()

    return [
      this.escapeCsvField(line.line_seq),
      this.escapeCsvField(line.beneficiary_name.trim()),
      this.escapeCsvField(line.account_number.trim()),
      this.escapeCsvField(normalizedIfsc),
      this.escapeCsvField(roundedAmount),
      this.escapeCsvField(line.transaction_reference.trim()),
      this.escapeCsvField(line.narration.trim()),
    ].join(',')
  }

  /**
   * Generates a complete bank batch transmission file and computes cryptographic SHA-256 batch hash.
   */
  public static generateBatchFile(
    batchId: string,
    orderNo: string | null | undefined,
    lines: BankBatchLineItem[]
  ): BankBatchFileOutput {
    const sortedLines = [...lines].sort((a, b) => a.line_seq - b.line_seq)
    const headerRow = this.CSV_HEADERS.join(',')
    const dataRows = sortedLines.map((line) => this.formatLineToCsv(line))
    const csvContent = [headerRow, ...dataRows].join('\r\n')

    // Compute cryptographic SHA-256 batch checksum across all transmission lines
    const batchHash = crypto
      .createHash('sha256')
      .update(csvContent, 'utf8')
      .digest('hex')

    let totalDecimal = 0
    for (const l of sortedLines) {
      totalDecimal += parseFloat(roundToBankers(l.amount, 2))
    }
    const totalAmount = roundToBankers(totalDecimal, 2)

    const now = Math.floor(Date.now() / 1000)
    const cleanOrderNo = (orderNo || batchId.slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, '_')
    const filename = `RTGS_BATCH_${cleanOrderNo}_${now}.csv`

    return {
      filename,
      csv_content: csvContent,
      batch_hash: batchHash,
      line_count: sortedLines.length,
      total_amount: totalAmount,
      generated_at: now,
    }
  }

  /**
   * Verifies the cryptographic transmission checksum of a CSV file content.
   */
  public static verifyBatchHash(csvContent: string, expectedHash: string): boolean {
    const computed = crypto
      .createHash('sha256')
      .update(csvContent, 'utf8')
      .digest('hex')
    return computed.toLowerCase() === expectedHash.toLowerCase()
  }
}
