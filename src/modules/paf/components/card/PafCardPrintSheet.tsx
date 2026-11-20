'use client'

import React, { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Printer, Download, Scissors, CheckCircle2, ShieldCheck, FileDown, Info, Loader2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { toast } from 'sonner'
import { pafCardConfig } from '@/core/config/paf-card.config'
import { PafDigitalCard } from './PafDigitalCard'
import type { FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'

export interface PafCardPrintSheetProps {
  cardData: FormattedPafCardData
  className?: string
}

export function PafCardPrintSheet({ cardData, className = '' }: PafCardPrintSheetProps) {
  const t = useTranslations('paf_census')
  const printContainerRef = useRef<HTMLDivElement>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [zoomScale, setZoomScale] = useState<number>(100)

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPdf = async () => {
    try {
      setIsExporting(true)
      const sanitizedPafId = (cardData.pafId || 'PAF').replace(/[^a-zA-Z0-9_-]/g, '_')
      const sanitizedCardNo = (cardData.cardNo || 'CARD').replace(/[^a-zA-Z0-9_-]/g, '_')
      const filename = `ECL_PAF_Card_${sanitizedPafId}_${sanitizedCardNo}.pdf`

      const res = await fetch(`/api/paf/family/${encodeURIComponent(cardData.pafId)}/card?format=pdf`)
      if (!res.ok) {
        throw new Error(`Failed to generate PDF (${res.status})`)
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      toast.success(t('messages.card_pdf_downloaded', { defaultMessage: 'PAF Card PDF downloaded successfully' }))
    } catch (err) {
      console.error('Failed to download PAF Card PDF:', err)
      toast.error(t('errors.generate_card_pdf_failed', { defaultMessage: 'Failed to generate PAF Card PDF' }))
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className={`paf-card-print-container flex flex-col items-center gap-6 w-full ${className}`}>
      {/* Top Action Toolbar (Hidden during print) */}
      <div className="print:hidden w-full max-w-5xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-lg shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              {t('card.official_docket_title', { defaultMessage: 'Official A4 Statutory Card Docket & Cutting Sheet' })}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('pages.paf_id_label', { defaultMessage: 'PAF ID:' })} <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{cardData.pafId}</span> · {t('card.head_name', { defaultMessage: 'Holder:' })} <span className="font-semibold text-slate-800 dark:text-slate-200">{cardData.holderName}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2.5 shrink-0">
          {/* Zoom / Scale Controls */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 text-xs">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-600 dark:text-slate-300"
              onClick={() => setZoomScale((prev) => Math.max(prev - 10, 50))}
              disabled={zoomScale <= 50}
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <span className="w-11 text-center font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 select-none">
              {zoomScale}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-600 dark:text-slate-300"
              onClick={() => setZoomScale((prev) => Math.min(prev + 10, 130))}
              disabled={zoomScale >= 130}
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900"
              onClick={() => setZoomScale(100)}
            >
              Reset
            </Button>
          </div>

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
            <span>{isExporting ? t('actions.generating_pdf', { defaultMessage: 'Generating PDF...' }) : t('actions.download_pdf', { defaultMessage: 'Download PDF' })}</span>
          </Button>

          <Button
            onClick={handlePrint}
            className="gap-2 bg-blue-700 hover:bg-blue-800 text-white text-xs shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>{t('actions.print_docket', { defaultMessage: 'Print Docket' })}</span>
          </Button>
        </div>
      </div>

      {/* A4 Sheet Preview Area with responsive zoom scaling */}
      <div className="w-full flex justify-center overflow-x-auto pb-8">
        <div
          className="transition-transform duration-150 ease-out"
          style={{
            transform: zoomScale === 100 ? undefined : `scale(${zoomScale / 100})`,
            transformOrigin: 'top center',
            marginBottom: zoomScale < 100 ? `-${(100 - zoomScale) * 2.8}mm` : undefined,
          }}
        >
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

        {/* Statutory PAF Identification & Beneficiary Dossier */}
        <div className="border border-slate-300 rounded-lg overflow-hidden bg-white mb-3">
          <div className="bg-blue-950 text-white px-3.5 py-1.5 flex items-center justify-between text-xs font-bold tracking-wide uppercase">
            <span>Statutory PAF Identification &amp; Beneficiary Dossier</span>
            <span className="text-[10px] text-blue-200 font-semibold tracking-normal normal-case">
              Govt. of India / Coal India R&amp;R Registry (DEC-11 / BR-36)
            </span>
          </div>

          <div className="grid grid-cols-2 divide-x divide-slate-200 p-3.5 gap-4 text-xs">
            {/* Left Panel: Primary Beneficiary Details */}
            <div className="space-y-2 pr-2">
              <div>
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  PAF Family Reference ID (16-Digit SSoT)
                </div>
                <div className="font-mono font-black text-slate-900 text-base md:text-lg tracking-wider">
                  {cardData.pafId}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Primary Beneficiary / Head
                </div>
                <div className="font-bold text-slate-900 text-sm uppercase">
                  {cardData.holderName}
                </div>
                <div className="text-slate-700 font-medium text-xs mt-0.5">
                  {cardData.careOf}
                </div>
              </div>

              <div className="pt-1">
                <span className="inline-block px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[11px] rounded tracking-wide uppercase">
                  Category: {cardData.category || 'LANDOWNER'}
                </span>
              </div>
            </div>

            {/* Right Panel: Security Validation & Jurisdiction */}
            <div className="space-y-2 pl-4">
              <div>
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Security Validation Token
                </div>
                <div className="font-mono font-black text-blue-800 text-base md:text-lg tracking-wider">
                  {cardData.securityIdentifier}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Official Card Registration No
                </div>
                <div className="font-mono font-bold text-slate-800 text-xs truncate" title={cardData.cardNo}>
                  {cardData.cardNo}
                </div>
              </div>

              <div className="text-xs space-y-0.5 text-slate-700">
                <div className="font-semibold text-slate-900">
                  Colliery: <strong>{cardData.collieryName || 'Central Colliery'}</strong> · Scheme: CIL R&amp;R Policy 2012
                </div>
                <div>
                  Mouza: <strong>{cardData.villageName || 'Sitarampur'}</strong> · Issue Date: {cardData.issueDate || '05 Nov, 2026'}
                </div>
                <div className="font-bold text-emerald-700 text-[11px] pt-0.5 uppercase tracking-wide">
                  Status: {cardData.cardStatus || 'ACTIVE'} ({cardData.cardType || 'ORIGINAL'})
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Guidelines Box */}
        <div className="border border-slate-300 rounded-lg p-3 bg-white mb-3">
          <div className="flex items-center gap-2 font-bold text-[11px] text-blue-950 uppercase border-b border-slate-200 pb-1.5 mb-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-800" />
            <span>{pafCardConfig.a4Sheet.guidelinesTitle}</span>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-[10px] text-slate-700 leading-normal">
            {pafCardConfig.a4Sheet.guidelines.map((guide, idx) => (
              <li key={idx} className="pl-1">
                {guide}
              </li>
            ))}
          </ol>
        </div>

        {/* Official Statutory Authentication & Endorsements */}
        <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/50 mb-3">
          <div className="font-bold text-[11px] text-blue-950 uppercase border-b border-slate-200 pb-1 mb-1.5 flex items-center justify-between">
            <span>Official Statutory Authentication &amp; Endorsements</span>
            <span className="text-[9px] font-normal text-slate-500">CIL R&amp;R Policy 2012 Certified</span>
          </div>
          <p className="text-[9.5px] text-slate-600 mb-6">
            The particulars above are certified to correspond with the official Census Roster of Project Affected Families.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6">
            <div className="border-t border-dashed border-slate-400 pt-1.5 text-center">
              <div className="font-bold text-[10px] text-slate-800 uppercase">SURVEY / CENSUS OFFICER</div>
              <div className="text-[8.5px] text-slate-500">Eastern Coalfields Limited</div>
            </div>
            <div className="border-t border-dashed border-slate-400 pt-1.5 text-center">
              <div className="font-bold text-[10px] text-slate-800 uppercase">NODAL OFFICER (R&amp;R / LAND)</div>
              <div className="text-[8.5px] text-slate-500">Eastern Coalfields Limited</div>
            </div>
            <div className="border-t border-dashed border-slate-400 pt-1.5 text-center">
              <div className="font-bold text-[10px] text-slate-800 uppercase">COMPETENT AUTHORITY / AREA GM</div>
              <div className="text-[8.5px] text-slate-500">Eastern Coalfields Limited</div>
            </div>
          </div>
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
