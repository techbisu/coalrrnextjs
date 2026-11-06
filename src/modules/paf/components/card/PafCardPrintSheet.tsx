'use client'

import React, { useRef, useState } from 'react'
import { Printer, Download, Scissors, CheckCircle2, ShieldCheck, FileDown, Info, Loader2 } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { toast } from 'sonner'
import { pafCardConfig } from '@/core/config/paf-card.config'
import { PafDigitalCard } from './PafDigitalCard'
import type { FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'
import { downloadPafCardPdf } from '@/modules/paf/services/PafCardPdfGenerator'

export interface PafCardPrintSheetProps {
  cardData: FormattedPafCardData
  className?: string
}

export function PafCardPrintSheet({ cardData, className = '' }: PafCardPrintSheetProps) {
  const printContainerRef = useRef<HTMLDivElement>(null)
  const [isExporting, setIsExporting] = useState(false)

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPdf = async () => {
    try {
      setIsExporting(true)
      await downloadPafCardPdf(cardData)
      toast.success('PAF Card PDF downloaded successfully')
    } catch (err) {
      console.error('Failed to download PAF Card PDF:', err)
      toast.error('Failed to generate PAF Card PDF')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className={`paf-card-print-container flex flex-col items-center gap-6 ${className}`}>
      {/* Top Action Toolbar (Hidden during print) */}
      <div className="print:hidden w-full max-w-4xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-lg shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              Official A4 Statutory Card Docket &amp; Cutting Sheet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              PAF ID: <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{cardData.pafId}</span> · Holder: <span className="font-semibold text-slate-800 dark:text-slate-200">{cardData.holderName}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            onClick={handleDownloadPdf}
            variant="outline"
            disabled={isExporting}
            className="gap-2 border-blue-600 text-blue-700 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-950/40 text-xs shadow-2xs"
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
            ) : (
              <Download className="w-4 h-4 text-blue-600" />
            )}
            <span>{isExporting ? 'Generating PDF...' : 'Download PDF'}</span>
          </Button>

          <Button
            onClick={handlePrint}
            className="gap-2 bg-blue-700 hover:bg-blue-800 text-white text-xs shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>Print Docket</span>
          </Button>
        </div>
      </div>

      {/* A4 Sheet Preview Area */}
      <div
        ref={printContainerRef}
        id="paf-a4-print-sheet"
        className="w-[210mm] min-h-[297mm] bg-white text-slate-900 p-[10mm] shadow-2xl border border-slate-200 mx-auto box-border flex flex-col justify-between print:shadow-none print:border-none print:m-0 print:p-[8mm]"
        style={{
          fontFamily: pafCardConfig.theme.fontFamily,
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        {/* Header Band */}
        <div className="border-b-2 border-blue-900 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {/* Preserve raw <img> for window.print() CSS page media printing */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="ECL Emblem" className="w-12 h-14 object-contain" />
              <div>
                <div className="font-black text-[15px] tracking-wide text-blue-950 uppercase">
                  {pafCardConfig.company.nameEn}
                </div>
                <div className="text-[10px] text-slate-600 font-semibold tracking-tight">
                  {pafCardConfig.company.subsidiaryText}
                </div>
                <div className="text-[9px] text-slate-500">
                  {pafCardConfig.company.nameBn} • {pafCardConfig.company.nameHi}
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block px-2.5 py-1 bg-blue-950 text-white font-extrabold text-[11px] rounded tracking-wider uppercase">
                STATUTORY IDENTITY DOCKET
              </span>
              <div className="text-[10px] text-slate-500 font-mono mt-1 font-semibold">
                DATE: {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </div>
            </div>
          </div>

          <div className="mt-3 text-center">
            <h1 className="font-extrabold text-[14px] text-slate-900 uppercase tracking-wider">
              {pafCardConfig.a4Sheet.docketTitle}
            </h1>
            <p className="text-[10px] text-slate-600 mt-0.5">
              {pafCardConfig.a4Sheet.docketSubtitle}
            </p>
          </div>
        </div>

        {/* Card Pair with Dotted Paper Cutting Guides */}
        <div className="my-4">
          <div className="flex items-center justify-center gap-2 text-slate-500 text-[11px] font-semibold mb-2">
            <Scissors className="w-4 h-4 text-slate-600" />
            <span>PAPER CUTTING &amp; LAMINATION BOUNDARY — CUT CAREFULLY ALONG DASHED LINES</span>
          </div>

          {/* Side-by-side CR-80 Cards: 85.6mm + 10mm fold line + 85.6mm = 181.2mm total width */}
          <div
            className="relative border-2 border-dashed border-slate-400 bg-slate-50/50 p-[4mm] rounded-xl flex items-center justify-center mx-auto"
            style={{
              width: '181.2mm',
              boxSizing: 'border-box',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          >
            {/* Scissor Marker Corner Badges */}
            <div className="absolute -top-3 left-4 bg-white px-2 py-0.5 text-[9px] text-slate-600 border border-dashed border-slate-400 rounded flex items-center gap-1 font-mono">
              <Scissors className="w-3 h-3" /> Cut Line (CR-80 Standard: 85.6mm × 53.98mm)
            </div>

            {/* Side-by-side Layout with 10mm fold separator */}
            <div className="flex items-center justify-between w-full">
              {/* Front Card (85.6mm) */}
              <div className="relative shrink-0">
                <div className="absolute -top-2.5 left-2 bg-blue-950 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow-xs z-20">
                  CARD FRONT
                </div>
                <PafDigitalCard cardData={cardData} side="front" forPrint={true} />
              </div>

              {/* Center Fold Divider Line (10mm width) */}
              <div className="flex flex-col items-center justify-center h-[53.98mm] w-[10mm] text-slate-400 shrink-0">
                <div className="w-[1px] h-full border-r-2 border-dashed border-slate-400" />
                <span className="text-[7pt] font-mono whitespace-nowrap text-slate-500 py-1 rotate-90">
                  ╌ FOLD ╌
                </span>
                <div className="w-[1px] h-full border-r-2 border-dashed border-slate-400" />
              </div>

              {/* Back Card (85.6mm) */}
              <div className="relative shrink-0">
                <div className="absolute -top-2.5 left-2 bg-slate-800 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow-xs z-20">
                  CARD BACK
                </div>
                <PafDigitalCard cardData={cardData} side="back" forPrint={true} />
              </div>
            </div>
          </div>

          {/* Cutting note */}
          <div className="text-center text-[9px] text-slate-500 mt-2 italic">
            ISO CR-80 PVC standard identity specifications (85.6mm × 53.98mm). Fits standard card laminating sleeves.
          </div>
        </div>

        {/* Verification & Metadata Summary Box */}
        <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[10px] mb-3">
          <div>
            <div className="text-slate-500 uppercase font-semibold">PAF Family Reference</div>
            <div className="font-mono font-bold text-slate-900 text-[11px]">{cardData.pafId}</div>
            <div className="text-slate-600 font-medium mt-0.5">Primary Holder: <strong>{cardData.holderName}</strong></div>
          </div>
          <div>
            <div className="text-slate-500 uppercase font-semibold">Security Validation Token</div>
            <div className="font-mono font-bold text-blue-900 text-[11px]">{cardData.securityIdentifier}</div>
            <div className="text-slate-600 font-medium mt-0.5">Card Number: <span className="font-mono">{cardData.cardNo}</span></div>
          </div>
        </div>

        {/* Guidelines Box */}
        <div className="border border-slate-300 rounded-lg p-3 bg-white">
          <div className="flex items-center gap-2 font-bold text-[11px] text-blue-950 uppercase border-b border-slate-200 pb-1.5 mb-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-800" />
            <span>{pafCardConfig.a4Sheet.guidelinesTitle}</span>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-[9.5px] text-slate-700 leading-normal">
            {pafCardConfig.a4Sheet.guidelines.map((guide, idx) => (
              <li key={idx} className="pl-1">
                {guide}
              </li>
            ))}
          </ol>
        </div>

        {/* Docket Footer */}
        <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-[8.5px] text-slate-500 mt-3">
          <div>
            CONFIDENTIAL &amp; PROPRIETARY — EASTERN COALFIELDS LIMITED (GOVT. OF INDIA)
          </div>
          <div>
            COALRR NEXT-GEN R&amp;R PORTAL · DOC REF: PAF-ID-DOCKET-A4
          </div>
        </div>
      </div>

      {/* Embedded High-Precision Print Styling */}
      <style>{`
        @media print {
          html, body {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            min-height: 297mm !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Hide all interactive chrome, toolbars, headers, and footers */
          header, footer, nav, aside, button, .print\\:hidden {
            display: none !important;
          }

          /* Remove Radix modal containment restrictions if opened in modal */
          [role="dialog"] {
            position: static !important;
            inset: auto !important;
            transform: none !important;
            overflow: visible !important;
            max-height: none !important;
            max-width: none !important;
            width: 100% !important;
            border: none !important;
            background: transparent !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          [data-radix-portal] {
            position: static !important;
          }

          /* A4 Sheet Print Presentation */
          #paf-a4-print-sheet {
            display: flex !important;
            visibility: visible !important;
            position: relative !important;
            width: 210mm !important;
            min-height: 297mm !important;
            margin: 0 auto !important;
            padding: 8mm !important;
            box-sizing: border-box !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          #paf-a4-print-sheet * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          @page {
            size: A4 portrait;
            margin: 0mm;
          }
        }
      `}</style>
    </div>
  )
}
