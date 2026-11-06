'use client'

import React, { useEffect, useState } from 'react'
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

  useEffect(() => {
    if (cardData.qrCodeValue) {
      QRCode.toDataURL(cardData.qrCodeValue, {
        width: forPrint ? 140 : 180,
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
            <div className="w-[5.5mm] h-[6.5mm] shrink-0 flex items-center justify-center bg-white/10 rounded-full p-[0.4mm] border border-white/20">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pafCardConfig.company.logoUrl}
                alt="ECL Logo"
                className="w-full h-full object-contain filter brightness-0 invert"
              />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold text-[6.5pt] tracking-wide uppercase text-white font-sans">
                {pafCardConfig.company.nameEn}
              </div>
              <div className="text-[4.2pt] text-blue-100 font-medium tracking-tight">
                {pafCardConfig.company.subsidiaryText}
              </div>
              <div className="text-[4.2pt] text-blue-200 font-normal">
                {pafCardConfig.company.nameBn} • {pafCardConfig.company.nameHi}
              </div>
            </div>
          </div>

          {showCardTitle && (
            <div className="font-black text-[7.5pt] tracking-wider text-white px-[1.5mm] py-[0.5mm] rounded uppercase font-sans">
              {pafCardConfig.company.headerTitle}
            </div>
          )}
        </div>
      )
    }

    return (
      <div
        className="relative flex items-center justify-between px-3 py-1.5 rounded-t-xl text-white select-none overflow-hidden shrink-0"
        style={{
          background: pafCardConfig.theme.headerGradient,
        }}
      >
        <div className="flex items-center gap-2">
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
            <div className="font-extrabold text-[12px] tracking-wide uppercase text-white drop-shadow-sm font-sans">
              {pafCardConfig.company.nameEn}
            </div>
            <div className="text-[7.5px] text-blue-100 font-medium tracking-tight">
              {pafCardConfig.company.subsidiaryText}
            </div>
            <div className="text-[7.5px] text-blue-200 font-normal">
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
          <div className="relative z-10 flex-1 px-[2.5mm] py-[1.5mm] flex items-start gap-[2mm] overflow-hidden">
            {renderWatermark()}

            {/* Passport Photo Frame */}
            <div className="w-[17.5mm] h-[21.5mm] shrink-0 rounded border border-slate-300 bg-slate-100 p-[0.5mm] flex items-center justify-center overflow-hidden">
              {cardData.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cardData.photoUrl}
                  alt={cardData.holderName}
                  className="w-full h-full object-cover rounded"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-400">
                  <svg className="w-[6mm] h-[6mm]" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                  </svg>
                  <span className="text-[5pt] uppercase tracking-wider font-semibold">Photo</span>
                </div>
              )}
            </div>

            {/* Personal Details */}
            <div className="flex-1 min-w-0 pr-[1mm] text-[6pt] leading-[1.25]">
              <div className="font-extrabold text-[7.5pt] text-slate-900 tracking-wide uppercase truncate">
                {cardData.holderName}
              </div>

              <div className="font-semibold text-slate-800 text-[6pt] truncate">
                {cardData.careOf}
              </div>

              <div className="font-semibold text-slate-800 text-[6pt]">
                {cardData.dobFormatted}
              </div>

              <div className="font-semibold text-slate-800 text-[6pt]">
                {cardData.gender}
              </div>

              <div className="text-[5.5pt] text-slate-700 leading-tight pt-[0.5mm] font-medium line-clamp-2">
                {cardData.fullAddress}
              </div>
            </div>

            {/* Scannable QR Code */}
            <div className="w-[16mm] h-[16mm] shrink-0 flex flex-col items-center justify-center bg-white p-[0.3mm] rounded border border-slate-200 shadow-2xs">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt="PAF QR Code" className="w-full h-full object-contain" />
              ) : (
                <div className="w-full h-full bg-slate-100 rounded" />
              )}
            </div>
          </div>

          {/* Security Identifier Footer */}
          <div className="relative z-10 w-full py-[1mm] px-[2mm] bg-white border-t border-slate-200 flex items-center justify-center">
            <span className="font-serif font-black text-[9.5pt] tracking-[0.25em] text-slate-900 select-all">
              {cardData.securityIdentifier}
            </span>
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
        <div className="relative z-10 flex-1 px-3 py-2 flex items-start gap-2.5">
          {renderWatermark()}

          {/* Passport Photo Frame */}
          <div className="w-[88px] h-[106px] shrink-0 rounded-lg border-2 border-slate-300 bg-slate-100 p-1 shadow-inner flex items-center justify-center overflow-hidden">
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
                <span className="text-[8px] uppercase tracking-wider font-semibold mt-1">Photo</span>
              </div>
            )}
          </div>

          {/* Personal Details */}
          <div className="flex-1 min-w-0 pr-1 text-[11px] leading-snug">
            <div className="font-extrabold text-[13px] text-slate-900 tracking-wide uppercase truncate pb-0.5">
              {cardData.holderName}
            </div>

            <div className="font-semibold text-slate-800 text-[10.5px] truncate">
              {cardData.careOf}
            </div>

            <div className="font-semibold text-slate-800 text-[10.5px]">
              {cardData.dobFormatted}
            </div>

            <div className="font-semibold text-slate-800 text-[10.5px]">
              {cardData.gender}
            </div>

            <div className="text-[10px] text-slate-700 leading-tight pt-0.5 font-medium line-clamp-2">
              {cardData.fullAddress}
            </div>
          </div>

          {/* Scannable QR Code */}
          <div className="w-[82px] h-[82px] shrink-0 flex flex-col items-center justify-center bg-white p-0.5 rounded border border-slate-200 shadow-sm">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="PAF QR Code" className="w-full h-full object-contain" />
            ) : (
              <div className="w-full h-full bg-slate-100 animate-pulse rounded" />
            )}
          </div>
        </div>

        {/* Security Identifier Footer */}
        <div className="relative z-10 w-full py-1.5 px-3 bg-white border-t border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[9px] font-mono font-bold text-slate-500 uppercase">CR-80 PVC</span>
          </div>
          <span className="font-serif font-black text-[17px] tracking-[0.25em] text-slate-900 select-all">
            {cardData.securityIdentifier}
          </span>
          <span className="text-[9px] font-mono text-slate-400">ECL R&amp;R</span>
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
          <div className="relative z-10 flex-1 px-[2.5mm] py-[1.5mm] flex flex-col justify-between text-[5.5pt] text-slate-800 leading-tight">
            {renderWatermark()}

            <div className="space-y-[0.8mm]">
              <div>
                <div className="font-bold text-[6pt] text-slate-900">
                  {cardData.issuingAuthority.startsWith('निर्गम') ? (
                    <>
                      <span className="block font-semibold">{pafCardConfig.policy.policyHeader}</span>
                      <span className="font-bold">{cardData.issuingAuthority}</span>
                    </>
                  ) : (
                    cardData.issuingAuthority
                  )}
                </div>
              </div>

              <div className="space-y-[0.3mm]">
                <div className="font-bold text-[5.8pt] text-slate-900">
                  {pafCardConfig.policy.instructionHeader}
                </div>
                <p className="text-[5pt] text-slate-700 leading-tight">
                  {cardData.lossInstructionHi}
                </p>
                <p className="text-[4.8pt] text-slate-600 leading-tight">
                  {cardData.lossInstructionEn}
                </p>
              </div>

              <div className="font-bold text-[5pt] text-slate-900">
                {cardData.usageNotice}
              </div>
            </div>

            {/* Footer Consent & Disclaimer Bar */}
            <div className="pt-[0.8mm] border-t border-slate-200">
              <div className="text-[4.5pt] text-slate-600 font-medium text-center">
                {cardData.consentStatement}
              </div>
              <div className="text-[4.5pt] text-slate-700 font-semibold text-center pt-[0.2mm]">
                {cardData.footerDisclaimer}
              </div>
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
        <div className="relative z-10 flex-1 px-4 py-2 flex flex-col justify-between text-[9.5px] text-slate-800 leading-tight">
          {renderWatermark()}

          <div className="space-y-1">
            {/* Card Policy & Issuing Authority */}
            <div>
              <div className="font-bold text-[10.5px] text-slate-900">
                {cardData.issuingAuthority.startsWith('निर्गम') ? (
                  <>
                    <span className="block font-semibold">{pafCardConfig.policy.policyHeader}</span>
                    <span className="font-bold">{cardData.issuingAuthority}</span>
                  </>
                ) : (
                  cardData.issuingAuthority
                )}
              </div>
            </div>

            {/* Instructions */}
            <div className="space-y-0.5 pt-0.5">
              <div className="font-bold text-[10px] text-slate-900">
                {pafCardConfig.policy.instructionHeader}
              </div>
              <p className="text-[9px] text-slate-700 leading-tight">
                {cardData.lossInstructionHi}
              </p>
              <p className="text-[8.5px] text-slate-600 leading-tight">
                {cardData.lossInstructionEn}
              </p>
            </div>

            {/* R&R Notice */}
            <div className="pt-1 font-bold text-[9px] text-slate-900">
              {cardData.usageNotice}
            </div>
          </div>

          {/* Footer Consent & Disclaimer Bar */}
          <div className="pt-1 border-t border-slate-200 mt-1">
            <div className="text-[8px] text-slate-600 font-medium text-center">
              {cardData.consentStatement}
            </div>
            <div className="text-[8px] text-slate-700 font-semibold text-center pt-0.5">
              {cardData.footerDisclaimer}
            </div>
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
