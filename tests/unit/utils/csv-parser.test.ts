import { describe, it, expect } from 'vitest'
import { parseCsvRows, parseBankReturnCsv } from '@/lib/utils/csv-parser'

describe('csv-parser utils', () => {
  describe('parseCsvRows', () => {
    it('parses standard comma-separated lines', () => {
      const csv = 'col1,col2,col3\r\nval1,val2,val3\r\nval4,val5,val6'
      const rows = parseCsvRows(csv)
      expect(rows).toEqual([
        ['col1', 'col2', 'col3'],
        ['val1', 'val2', 'val3'],
        ['val4', 'val5', 'val6'],
      ])
    })

    it('handles quoted fields with commas and escaped quotes', () => {
      const csv = 'Name,Address\n"John Doe","123 Main St, Apt 4"\n"Jane ""The Boss"" Doe","5th Ave"'
      const rows = parseCsvRows(csv)
      expect(rows).toEqual([
        ['Name', 'Address'],
        ['John Doe', '123 Main St, Apt 4'],
        ['Jane "The Boss" Doe', '5th Ave'],
      ])
    })

    it('handles empty and whitespace rows gracefully', () => {
      const csv = 'a,b\n\n\r\nc,d\n'
      const rows = parseCsvRows(csv)
      expect(rows).toEqual([
        ['a', 'b'],
        ['c', 'd'],
      ])
    })
  })

  describe('parseBankReturnCsv', () => {
    it('parses standard Bank Return CSV with headers', () => {
      const csv = `Transaction Reference,UTR Number,Status
TXN-1001-001,SBIN002938491823,SUCCESS
TXN-1001-002,SBIN002938491824,PAID
TXN-1001-003,SBIN002938491825,FAILED`

      const records = parseBankReturnCsv(csv)
      expect(records).toHaveLength(3)

      expect(records[0]).toEqual({
        raw_reference: 'TXN-1001-001',
        utr_number: 'SBIN002938491823',
        status: 'SUCCESS',
        is_success: true,
        line_seq: undefined,
        amount: undefined,
      })

      expect(records[1].is_success).toBe(true)
      expect(records[2].is_success).toBe(false)
      expect(records[2].status).toBe('FAILED')
    })

    it('parses Line ID and UTR headers case-insensitively', () => {
      const csv = `line_id,utr_reference,state
LINE-01,AXIS000998811,Settled
LINE-02,AXIS000998812,REJECTED`

      const records = parseBankReturnCsv(csv)
      expect(records).toHaveLength(2)
      expect(records[0].raw_reference).toBe('LINE-01')
      expect(records[0].utr_number).toBe('AXIS000998811')
      expect(records[0].is_success).toBe(true)
      expect(records[1].is_success).toBe(false)
    })

    it('handles numeric line sequence as reference', () => {
      const csv = `Line Seq,UTR,Status
1,HDFC0001234,SUCCESS
2,HDFC0005678,PROCESSED`

      const records = parseBankReturnCsv(csv)
      expect(records).toHaveLength(2)
      expect(records[0].line_seq).toBe(1)
      expect(records[1].line_seq).toBe(2)
    })

    it('handles headless CSVs fallback', () => {
      const csv = `TXN-REF-A,UTR-A,SUCCESS\nTXN-REF-B,UTR-B,SUCCESS`
      const records = parseBankReturnCsv(csv)
      expect(records).toHaveLength(2)
      expect(records[0].raw_reference).toBe('TXN-REF-A')
      expect(records[0].utr_number).toBe('UTR-A')
    })
  })
})
