'use client'

import React, { useRef } from 'react'
import { Printer, Download, Scissors, CheckCircle2, ShieldCheck } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { pafCardConfig } from '@/core/config/paf-card.config'
import { PafDigitalCard } from './PafDigitalCard'
import type { FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'

export interface PafCardPrintSheetProps {
  cardData: FormattedPafCardData
  className?: string
}

export function PafCardPrintSheet({ cardData, className = '' }: PafCardPrintSheetProps) {
  const printContainerRef = useRef<HTMLDivElement>(null)

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className={`paf-card-print-container flex flex-col items-center gap-6 ${className}`}>
      {/* Top Action Toolbar (Hidden during print) */}
      <div className="print:hidden w-full max-w-4xl flex items-center justify-between bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-lg">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Official A4 Card Print & Docket
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generated for PAF ID: <span className="font-mono font-semibold">{cardData.pafId}</span> · Card No: <span className="font-mono font-semibold">{cardData.cardNo}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button onClick={handlePrint} className="gap-2 bg-blue-700 hover:bg-blue-800 text-white">
            <Printer className="w-4 h-4" />
            Print A4 Sheet
          </Button>
        </div>
      </div>

      {/* A4 Sheet Preview Area */}
      <div
        ref={printContainerRef}
        id="paf-a4-print-sheet"
        className="w-[210mm] min-h-[297mm] bg-white text-slate-900 p-[12mm] shadow-2xl border border-slate-200 mx-auto box-border flex flex-col justify-between print:shadow-none print:border-none print:m-0 print:p-[10mm]"
        style={{
          fontFamily: pafCardConfig.theme.fontFamily,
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
        <div className="my-6">
          <div className="flex items-center justify-center gap-2 text-slate-500 text-[11px] font-semibold mb-3">
            <Scissors className="w-4 h-4 text-slate-600" />
            <span>PAPER CUTTING & LAMINATION BOUNDARY — CUT CAREFULLY ALONG DASHED LINES</span>
          </div>

          {/* Side-by-side CR-80 Cards inside Dashed Cut Box */}
          <div className="relative border-2 border-dashed border-slate-400 bg-slate-50/50 p-4 rounded-xl flex flex-col md:flex-row items-center justify-center gap-4">
            {/* Scissor Marker Corner Badges */}
            <div className="absolute -top-3 left-4 bg-white px-2 py-0.5 text-[10px] text-slate-600 border border-dashed border-slate-400 rounded flex items-center gap-1 font-mono">
              <Scissors className="w-3 h-3" /> Cut Line (CR-80 Standard: 85.6mm × 54mm)
            </div>

            {/* Front Card */}
            <div className="relative group">
              <div className="absolute -top-2.5 left-2 bg-blue-950 text-white text-[9px] font-bold px-2 py-0.5 rounded shadow-sm z-20">
                CARD FRONT
              </div>
              <PafDigitalCard cardData={cardData} side="front" forPrint={true} />
            </div>

            {/* Center Fold Divider Line */}
            <div className="hidden md:flex flex-col items-center justify-center h-[260px] px-1 text-slate-400">
              <div className="w-[1px] h-full border-r-2 border-dashed border-slate-400" />
              <span className="text-[8px] font-mono whitespace-nowrap text-slate-500 py-1 rotate-90">
                ╌ FOLD LINE ╌
              </span>
              <div className="w-[1px] h-full border-r-2 border-dashed border-slate-400" />
            </div>

            {/* Back Card */}
            <div className="relative group">
              <div className="absolute -top-2.5 left-2 bg-slate-800 text-white text-[9px] font-bold px-2 py-0.5 rounded shadow-sm z-20">
                CARD BACK
              </div>
              <PafDigitalCard cardData={cardData} side="back" forPrint={true} />
            </div>
          </div>

          {/* Cutting note */}
          <div className="text-center text-[9.5px] text-slate-500 mt-2 italic">
            Note: The card conforms to standard ISO CR-80 PVC identity specifications. Use standard laminating pouches.
          </div>
        </div>

        {/* Verification & Metadata Summary Box */}
        <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[10px] mb-4">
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
        <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-[8.5px] text-slate-500 mt-4">
          <div>
            CONFIDENTIAL & PROPRIETARY — EASTERN COALFIELDS LIMITED (GOVT. OF INDIA)
          </div>
          <div>
            COALRR NEXT-GEN R&R PORTAL · DOC REF: PAF-ID-DOCKET-A4
          </div>
        </div>
      </div>

      {/* Embedded Print Styling */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #paf-a4-print-sheet,
          #paf-a4-print-sheet * {
            visibility: visible;
          }
          #paf-a4-print-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 8mm;
            border: none !important;
            box-shadow: none !important;
          }
          @page {
            size: A4 portrait;
            margin: 5mm;
          }
        }
      `}</style>
    </div>
  )
}
