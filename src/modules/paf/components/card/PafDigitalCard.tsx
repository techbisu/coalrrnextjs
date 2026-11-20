'use client'

import * as React from 'react'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { pafCardConfig } from '@/core/config/paf-card.config'
import type { FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'

export interface PafDigitalCardProps {
  cardData: FormattedPafCardData
  /** Scale factor (1 = default screen display size, or specific mm/px) */
  scale?: number
  /** If true, renders exact CR-80 physical millimeter dimensions (85.6mm × 53.98mm) for print/export */
  forPrint?: boolean
  /** Active side to display: 'both' (side-by-side), 'front', or 'back' */
  side?: 'both' | 'front' | 'back'
  className?: string
}

export function PafDigitalCard({
  cardData,
  forPrint = false,
  side = 'both',
  className = '',
}: PafDigitalCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)

  // Split 16-digit security identifier into 4 chunks of 4 digits for uniform bold display
  const secIdChunks = React.useMemo(() => {
    const raw = (cardData.securityIdentifier || '').replace(/\s+/g, '')
    if (raw.length === 16) {
      return [raw.slice(0, 4), raw.slice(4, 8), raw.slice(8, 12), raw.slice(12, 16)]
    }
    const parts = (cardData.securityIdentifier || '').trim().split(/\s+/)
    return parts.length > 0 ? parts : [cardData.securityIdentifier]
  }, [cardData.securityIdentifier])

  useEffect(() => {
    if (cardData.qrCodeValue) {
      QRCode.toDataURL(cardData.qrCodeValue, {
        width: forPrint ? 160 : 200,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#FFFFFF',
        },
      })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(null))
    }
  }, [cardData.qrCodeValue, forPrint])

  // Exact CR-80 dimensions: 85.6mm width, 53.98mm height, 3.18mm corner radius
  const cardStyle: React.CSSProperties = forPrint
    ? {
        width: '85.6mm',
        height: '53.98mm',
        minWidth: '85.6mm',
        minHeight: '53.98mm',
        maxWidth: '85.6mm',
        maxHeight: '53.98mm',
        borderRadius: '3.18mm',
        backgroundColor: pafCardConfig.theme.cardBackground,
        color: pafCardConfig.theme.textColor,
        fontFamily: pafCardConfig.theme.fontFamily,
        boxSizing: 'border-box',
        overflow: 'hidden',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }
    : {
        width: '430px',
        height: '272px',
        minWidth: '430px',
        minHeight: '272px',
        borderRadius: '14px',
        backgroundColor: pafCardConfig.theme.cardBackground,
        color: pafCardConfig.theme.textColor,
        fontFamily: pafCardConfig.theme.fontFamily,
      }

  const renderHeader = (showCardTitle = false) => {
    if (forPrint) {
      return (
        <div
          className="relative flex items-center justify-between px-[2.5mm] py-[1.2mm] text-white select-none overflow-hidden shrink-0"
          style={{
            background: pafCardConfig.theme.headerGradient,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          <div className="flex items-center gap-[1.5mm]">
            <div className="w-[6mm] h-[7mm] shrink-0 flex items-center justify-center bg-white/10 rounded-full p-[0.4mm] border border-white/20">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pafCardConfig.company.logoUrl}
                alt="ECL Logo"
                className="w-full h-full object-contain filter brightness-0 invert"
              />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold text-[7pt] tracking-wide uppercase text-white font-sans">
                {pafCardConfig.company.nameEn}
              </div>
              <div className="text-[4.5pt] text-blue-100 font-medium tracking-tight">
                {pafCardConfig.company.subsidiaryText}
              </div>
              <div className="text-[4.5pt] text-blue-200 font-normal">
                {pafCardConfig.company.nameBn} • {pafCardConfig.company.nameHi}
              </div>
            </div>
          </div>

          {showCardTitle && (
            <div className="font-black text-[8pt] tracking-wider text-white px-[1.5mm] py-[0.5mm] rounded uppercase font-sans">
              {pafCardConfig.company.headerTitle}
            </div>
          )}
        </div>
      )
    }

    return (
      <div
        className="relative flex items-center justify-between px-3.5 py-2 rounded-t-xl text-white select-none overflow-hidden shrink-0"
        style={{
          background: pafCardConfig.theme.headerGradient,
        }}
      >
        <div className="flex items-center gap-2.5">
          {/* ECL Emblem / Logo */}
          <div className="w-8 h-9 shrink-0 flex items-center justify-center bg-white/10 rounded-full p-0.5 border border-white/20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pafCardConfig.company.logoUrl}
              alt="ECL Logo"
              className="w-full h-full object-contain filter brightness-0 invert"
            />
          </div>

          {/* Multilingual Titles */}
          <div className="leading-tight">
            <div className="font-extrabold text-[12.5px] tracking-wide uppercase text-white drop-shadow-sm font-sans">
              {pafCardConfig.company.nameEn}
            </div>
            <div className="text-[8px] text-blue-100 font-medium tracking-tight">
              {pafCardConfig.company.subsidiaryText}
            </div>
            <div className="text-[8px] text-blue-200 font-normal">
              {pafCardConfig.company.nameBn} • {pafCardConfig.company.nameHi}
            </div>
          </div>
        </div>

        {showCardTitle && (
          <div className="font-black text-[15px] tracking-wider text-white px-2 py-0.5 rounded uppercase drop-shadow font-sans">
            {pafCardConfig.company.headerTitle}
          </div>
        )}
      </div>
    )
  }

  const renderWatermark = () => (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.06] select-none z-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={pafCardConfig.company.watermarkUrl}
        alt="Watermark"
        className={forPrint ? "w-[32mm] h-[32mm] object-contain grayscale" : "w-48 h-48 object-contain grayscale"}
      />
    </div>
  )

  // ==========================================
  // FRONT SIDE
  // ==========================================
  const renderFrontCard = () => {
    if (forPrint) {
      return (
        <div
          className="relative flex flex-col justify-between border border-slate-300 overflow-hidden box-border bg-white"
          style={cardStyle}
        >
          {/* Top Blue Header */}
          {renderHeader(true)}

          {/* Main Content Area */}
          <div className="relative z-10 flex-1 px-[2.5mm] py-[1.2mm] flex items-center gap-[2.5mm] overflow-hidden">
            {renderWatermark()}

            {/* Passport Photo Frame */}
            <div className="w-[18.5mm] h-[22.5mm] shrink-0 rounded border border-slate-300 bg-slate-100 p-[0.5mm] flex items-center justify-center overflow-hidden">
              {cardData.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cardData.photoUrl}
                  alt={cardData.holderName}
                  className="w-full h-full object-cover rounded"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-400">
                  <svg className="w-[6.5mm] h-[6.5mm]" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                  </svg>
                  <span className="text-[5.5pt] uppercase tracking-wider font-semibold">Photo</span>
                </div>
              )}
            </div>

            {/* Personal Details */}
            <div className="flex-1 min-w-0 pr-[1mm] space-y-[0.6mm]">
              <div className="font-black text-[8.5pt] text-slate-900 tracking-wide uppercase truncate leading-tight border-b border-slate-200 pb-[0.3mm]">
                {cardData.holderName}
              </div>

              <div className="font-semibold text-slate-800 text-[6.8pt] truncate">
                {cardData.careOf}
              </div>

              <div className="flex items-center gap-[2mm] text-[6.5pt] font-semibold text-slate-800">
                <span>{cardData.dobFormatted}</span>
                <span>•</span>
                <span>{cardData.gender}</span>
              </div>

              <div className="flex items-center gap-[1.5mm] text-[6.2pt] leading-none">
                <span className="text-slate-500 font-medium">Category:</span>
                <span className="font-bold text-slate-900 bg-blue-50 px-[1mm] py-[0.3mm] rounded border border-blue-200 uppercase">
                  {(cardData.category || 'PAF').replace(/_/g, ' ')}
                </span>
                {cardData.villageName && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="font-semibold text-slate-800">{cardData.villageName}</span>
                  </>
                )}
              </div>

              <div className="text-[6.2pt] text-slate-700 leading-tight font-medium line-clamp-2">
                {cardData.fullAddress}
              </div>
            </div>

            {/* Scannable QR Code */}
            <div className="w-[17mm] h-[17mm] shrink-0 flex flex-col items-center justify-center bg-white p-[0.3mm] rounded border border-slate-200 shadow-2xs">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt="PAF QR Code" className="w-full h-full object-contain" />
              ) : (
                <div className="w-full h-full bg-slate-100 rounded" />
              )}
            </div>
          </div>

          {/* Security Identifier Footer */}
          <div className="relative z-10 w-full py-[1.2mm] px-[2.5mm] bg-white border-t border-slate-200 flex items-center justify-between">
            <span className="text-[5.5pt] font-mono font-bold text-slate-500 uppercase">ISO CR-80 PVC</span>
            <div className="flex items-center gap-[2mm] font-mono font-black text-[9.5pt] text-slate-900 tabular-nums select-all">
              {secIdChunks.map((chunk, idx) => (
                <span key={idx} className="tracking-wider">{chunk}</span>
              ))}
            </div>
            <span className="text-[5.5pt] font-mono text-slate-400">ECL R&amp;R</span>
          </div>
        </div>
      )
    }

    return (
      <div
        className="relative flex flex-col justify-between border border-slate-300 overflow-hidden shadow-lg hover:shadow-xl transition-shadow bg-white dark:bg-slate-900 rounded-xl"
        style={cardStyle}
      >
        {/* Top Blue Header */}
        {renderHeader(true)}

        {/* Main Content Area */}
        <div className="relative z-10 flex-1 px-3.5 py-2.5 flex items-center gap-3">
          {renderWatermark()}

          {/* Passport Photo Frame */}
          <div className="w-[92px] h-[116px] shrink-0 rounded-lg border-2 border-slate-300 bg-slate-100 p-1 shadow-inner flex items-center justify-center overflow-hidden">
            {cardData.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cardData.photoUrl}
                alt={cardData.holderName}
                className="w-full h-full object-cover rounded"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-400">
                <svg className="w-12 h-12" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                </svg>
                <span className="text-[9px] uppercase tracking-wider font-semibold mt-1">Photo</span>
              </div>
            )}
          </div>

          {/* Personal Details */}
          <div className="flex-1 min-w-0 pr-1 space-y-1">
            <div className="font-black text-[15px] text-slate-900 tracking-wide uppercase truncate leading-tight border-b border-slate-200/80 pb-1">
              {cardData.holderName}
            </div>

            <div className="font-semibold text-slate-800 text-[12.5px] truncate">
              {cardData.careOf}
            </div>

            <div className="flex items-center gap-2.5 text-[12px] font-semibold text-slate-800">
              <span>{cardData.dobFormatted}</span>
              <span>•</span>
              <span>{cardData.gender}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <span className="text-slate-500 font-medium text-[11px]">Category:</span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-blue-50 text-blue-900 border border-blue-200 uppercase tracking-wide">
                  {(cardData.category || 'PAF').replace(/_/g, ' ')}
                </span>
              </div>
              {cardData.villageName && (
                <div className="inline-flex items-center gap-1 text-slate-600 font-medium text-[11.5px]">
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-800 font-semibold">{cardData.villageName}</span>
                </div>
              )}
            </div>

            <div className="text-[11.5px] text-slate-700 leading-snug font-medium line-clamp-2 pt-0.5">
              {cardData.fullAddress}
            </div>
          </div>

          {/* Scannable QR Code */}
          <div className="w-[88px] h-[88px] shrink-0 flex flex-col items-center justify-center bg-white p-1 rounded-lg border border-slate-200 shadow-sm">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="PAF QR Code" className="w-full h-full object-contain" />
            ) : (
              <div className="w-full h-full bg-slate-100 animate-pulse rounded" />
            )}
          </div>
        </div>

        {/* Security Identifier Footer */}
        <div className="relative z-10 w-full py-1.5 px-3.5 bg-white border-t border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[9.5px] font-mono font-bold text-slate-500 uppercase">CR-80 PVC</span>
          </div>
          <div className="flex items-center gap-2.5 font-mono font-black text-[16px] text-slate-900 tabular-nums select-all">
            {secIdChunks.map((chunk, idx) => (
              <span key={idx} className="tracking-wider">{chunk}</span>
            ))}
          </div>
          <span className="text-[9.5px] font-mono text-slate-400">ECL R&amp;R</span>
        </div>
      </div>
    )
  }

  // ==========================================
  // BACK SIDE
  // ==========================================
  const renderBackCard = () => {
    if (forPrint) {
      return (
        <div
          className="relative flex flex-col justify-between border border-slate-300 overflow-hidden box-border bg-white"
          style={cardStyle}
        >
          {/* Top Blue Header */}
          {renderHeader(false)}

          {/* Main Policy Content Area */}
          <div className="relative z-10 flex-1 px-[3mm] py-[1.8mm] flex flex-col justify-between text-[6.2pt] text-slate-800 leading-tight">
            {renderWatermark()}

            <div className="space-y-[1.2mm]">
              <div>
                <div className="font-black text-[7.2pt] text-slate-900 leading-tight">
                  {cardData.issuingAuthority.startsWith('निर्गम') ? (
                    <>
                      <span className="block font-semibold text-blue-900 text-[6.5pt]">{pafCardConfig.policy.policyHeader}</span>
                      <span className="font-bold">{cardData.issuingAuthority}</span>
                    </>
                  ) : (
                    cardData.issuingAuthority
                  )}
                </div>
              </div>

              <div className="space-y-[0.5mm] border-l-2 border-primary/40 pl-[1.5mm]">
                <div className="font-bold text-[6.8pt] text-slate-900">
                  {pafCardConfig.policy.instructionHeader}
                </div>
                <p className="text-[6.2pt] text-slate-800 leading-tight">
                  {cardData.lossInstructionHi}
                </p>
                <p className="text-[5.8pt] text-slate-700 leading-tight">
                  {cardData.lossInstructionEn}
                </p>
              </div>

              <div className="font-bold text-[6.2pt] text-slate-900 bg-amber-500/10 p-[0.8mm] rounded border border-amber-500/20">
                {cardData.usageNotice}
              </div>
            </div>

            {/* Footer Consent & Disclaimer Bar */}
            <div className="pt-[0.8mm] pb-[0.5mm] border-t border-slate-200">
              <div className="text-[5.2pt] text-slate-600 font-medium text-center truncate">
                {cardData.consentStatement}
              </div>
              {cardData.footerDisclaimer && cardData.footerDisclaimer !== cardData.usageNotice && (
                <div className="text-[5.2pt] text-slate-800 font-bold text-center truncate">
                  {cardData.footerDisclaimer}
                </div>
              )}
            </div>
          </div>
        </div>
      )
    }

    return (
      <div
        className="relative flex flex-col justify-between border border-slate-300 overflow-hidden shadow-lg hover:shadow-xl transition-shadow bg-white dark:bg-slate-900 rounded-xl"
        style={cardStyle}
      >
        {/* Top Blue Header */}
        {renderHeader(false)}

        {/* Main Policy Content Area */}
        <div className="relative z-10 flex-1 px-4 pt-2.5 pb-2.5 flex flex-col justify-between text-[11px] text-slate-800 leading-tight">
          {renderWatermark()}

          <div className="space-y-1.5">
            {/* Card Policy & Issuing Authority */}
            <div>
              <div className="font-black text-[12.5px] text-slate-900 leading-snug">
                {cardData.issuingAuthority.startsWith('निर्गम') ? (
                  <>
                    <span className="block font-semibold text-blue-900 text-[11px]">{pafCardConfig.policy.policyHeader}</span>
                    <span className="font-bold">{cardData.issuingAuthority}</span>
                  </>
                ) : (
                  cardData.issuingAuthority
                )}
              </div>
            </div>

            {/* Instructions */}
            <div className="space-y-0.5 border-l-2 border-primary/40 pl-2">
              <div className="font-bold text-[11.5px] text-slate-900">
                {pafCardConfig.policy.instructionHeader}
              </div>
              <p className="text-[11px] text-slate-800 leading-snug">
                {cardData.lossInstructionHi}
              </p>
              <p className="text-[10.5px] text-slate-700 leading-snug">
                {cardData.lossInstructionEn}
              </p>
            </div>

            {/* R&R Notice */}
            <div className="font-semibold text-[10.5px] text-slate-900 bg-amber-500/10 p-1.5 rounded-md border border-amber-500/20 leading-snug">
              {cardData.usageNotice}
            </div>
          </div>

          {/* Footer Consent & Disclaimer Bar */}
          <div className="pt-1.5 pb-1 border-t border-slate-200 mt-1 space-y-0.5">
            <div className="text-[9.5px] text-slate-600 font-medium text-center truncate">
              {cardData.consentStatement}
            </div>
            {cardData.footerDisclaimer && cardData.footerDisclaimer !== cardData.usageNotice && (
              <div className="text-[9.5px] text-slate-800 font-bold text-center truncate">
                {cardData.footerDisclaimer}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`paf-digital-card-container inline-flex flex-wrap items-center justify-center gap-6 ${className}`}
    >
      {(side === 'both' || side === 'front') && renderFrontCard()}
      {(side === 'both' || side === 'back') && renderBackCard()}
    </div>
  )
}
