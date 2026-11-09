/**
 * Generic CSV Parser & Bank Return File Processor.
 *
 * Conforms to RFC 4180 rules (quoted fields, commas, escaped quotes, CRLF/LF).
 * Normalizes Bank Return CSV acknowledgments for bulk settlement matching.
 */

export interface ParsedCsvRow {
  [header: string]: string
}

export interface BankReturnRecord {
  raw_reference: string
  utr_number: string
  status: string
  is_success: boolean
  line_seq?: number
  amount?: string
  remarks?: string
}

/**
 * Standard RFC 4180 CSV tokenizer supporting quoted values, escaped quotes, and CRLF.
 */
export function parseCsvRows(text: string): string[][] {
  const lines: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let i = 0

  while (i < text.length) {
    const char = text[i]
    const nextChar = text[i + 1]

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"'
          i += 2
          continue
        } else {
          inQuotes = false
          i++
          continue
        }
      } else {
        currentField += char
        i++
        continue
      }
    } else {
      if (char === '"') {
        inQuotes = true
        i++
        continue
      } else if (char === ',') {
        currentRow.push(currentField.trim())
        currentField = ''
        i++
        continue
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentField.trim())
        currentField = ''
        if (currentRow.some((f) => f.length > 0)) {
          lines.push(currentRow)
        }
        currentRow = []
        i += 2
        continue
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentField.trim())
        currentField = ''
        if (currentRow.some((f) => f.length > 0)) {
          lines.push(currentRow)
        }
        currentRow = []
        i++
        continue
      } else {
        currentField += char
        i++
        continue
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.some((f) => f.length > 0)) {
      lines.push(currentRow)
    }
  }

  return lines
}

/**
 * Parses Bank Return CSV content into structured BankReturnRecord items.
 *
 * Supported Column Headers:
 * - Reference: "Transaction Reference", "Line ID", "Txn Ref", "Ref", "Claim ID", "Line Seq"
 * - UTR: "UTR Number", "UTR", "utr_reference", "Bank Reference", "URN", "Ack Reference"
 * - Status: "Status", "Txn Status", "Result", "State"
 */
export function parseBankReturnCsv(csvContent: string): BankReturnRecord[] {
  if (!csvContent || !csvContent.trim()) return []

  const rows = parseCsvRows(csvContent.trim())
  if (rows.length === 0) return []

  const normalizedHeaders = rows[0].map((h) => h.toLowerCase().trim().replace(/[\s_-]+/g, ''))

  let refIdx = -1
  let utrIdx = -1
  let statusIdx = -1
  let amountIdx = -1

  normalizedHeaders.forEach((h, idx) => {
    if (
      refIdx === -1 &&
      (h === 'transactionreference' ||
        h === 'txnreference' ||
        h === 'txnref' ||
        h === 'reference' ||
        h === 'ref' ||
        h === 'lineid' ||
        h === 'claimid' ||
        h === 'lineseq' ||
        h === 'seq')
    ) {
      refIdx = idx
    } else if (
      utrIdx === -1 &&
      (h === 'utr' ||
        h === 'utrnumber' ||
        h === 'utrreference' ||
        h === 'bankreference' ||
        h === 'urn' ||
        h === 'rtgsurn' ||
        h === 'ackreference' ||
        h === 'bankref')
    ) {
      utrIdx = idx
    } else if (
      statusIdx === -1 &&
      (h === 'status' || h === 'state' || h === 'result' || h === 'txnstatus')
    ) {
      statusIdx = idx
    } else if (
      amountIdx === -1 &&
      (h === 'amount' || h === 'amt' || h === 'totalamount')
    ) {
      amountIdx = idx
    }
  })

  let startIdx = 1
  // If neither reference nor UTR header was detected, treat as headless
  if (refIdx === -1 && utrIdx === -1) {
    refIdx = 0
    utrIdx = 1
    statusIdx = rows[0].length > 2 ? 2 : -1
    startIdx = 0
  } else if (refIdx === -1) {
    refIdx = 0
  } else if (utrIdx === -1) {
    const unassigned = [0, 1, 2].find((c) => c !== refIdx && c !== statusIdx)
    utrIdx = unassigned ?? 1
  }

  const records: BankReturnRecord[] = []

  for (let r = startIdx; r < rows.length; r++) {
    const row = rows[r]
    if (row.length === 0) continue

    const rawRef = (row[refIdx] ?? '').trim()
    const rawUtr = (row[utrIdx] ?? '').trim()
    const rawStatus = statusIdx !== -1 && row[statusIdx] ? row[statusIdx].trim() : 'SUCCESS'
    const rawAmount = amountIdx !== -1 && row[amountIdx] ? row[amountIdx].trim() : undefined

    if (!rawRef && !rawUtr) continue

    const isSuccess =
      !rawStatus ||
      /^(success|paid|settled|confirmed|processed|ok|completed|done|cr|active|passed)$/i.test(
        rawStatus
      )

    const seqNumber = !isNaN(Number(rawRef)) ? Number(rawRef) : undefined

    records.push({
      raw_reference: rawRef,
      utr_number: rawUtr,
      status: rawStatus.toUpperCase(),
      is_success: isSuccess,
      line_seq: seqNumber,
      amount: rawAmount,
    })
  }

  return records
}
