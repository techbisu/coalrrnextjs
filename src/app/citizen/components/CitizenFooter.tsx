'use client'

import React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  ExternalLink,
  Clock,
  Landmark,
  FileText,
  Users,
  CheckCircle2,
  Lock,
} from 'lucide-react'
import { citizenConfig } from '@/core/config/citizen.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export function CitizenFooter() {
  const t = useAppTranslation('citizen')
  const currentYear = new Date().getFullYear()

  return (
    <footer
      aria-label={t('footer.aria_label', 'Statutory Citizen Portal Footer')}
      className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-300 dark:bg-slate-950 dark:text-slate-400 transition-colors"
    >
      {/* TIER 1: Ministry of Coal & ECL Enterprise Branding Banner */}
      <div className="border-b border-slate-800/80 bg-slate-950/70 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 p-1.5 border border-white/20 shadow-inner">
              <Image
                src={citizenConfig.company.logoUrl}
                alt={citizenConfig.company.nameEn}
                width={44}
                height={44}
                priority
                unoptimized
                className="h-full w-full object-contain filter brightness-0 invert"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <span>{citizenConfig.company.govtOfIndiaEn}</span>
                <span className="text-slate-600 dark:text-slate-600">•</span>
                <span>{citizenConfig.company.ministryNameEn}</span>
              </div>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                {citizenConfig.company.nameEn}
              </h2>
              <p className="text-xs text-slate-400">
                {citizenConfig.company.subsidiaryText}
              </p>
            </div>
          </div>

          {/* Toll-free Grievance Helpline Badge */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-3.5 backdrop-blur-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <Phone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                {t('footer.helpline_title', 'Toll-Free Grievance Helpline')}
              </p>
              <a
                href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
                className="text-base font-mono font-bold text-white hover:text-emerald-300 transition-colors"
              >
                {citizenConfig.contact.tollFreeHelpline}
              </a>
              <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                <Clock className="h-3 w-3 text-slate-500" />
                {citizenConfig.contact.helplineTiming}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* TIER 2: Multi-Column Statutory Navigation & Contact Info */}
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">

          {/* Col 1: Statutory Mandate & Portal Info */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Landmark className="h-4 w-4 text-emerald-400" />
              {t('footer.col1_title', 'Statutory Land Mandate')}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              {t(
                'footer.col1_desc',
                'COALRR provides an immutable digital registry for Coal Bearing Areas (A&D) Act 1957 land acquisition, rehabilitation, census verification, and compensation management.'
              )}
            </p>
            <div className="pt-2 text-[11px] text-slate-400 space-y-1.5">
              <div className="flex items-center gap-1.5 text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>CBA (A&amp;D) Act, 1957 Statutory Portal</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>RFCTLARR Act, 2013 Benefit Schedules</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>CIL R&amp;R Policy 2012 Certified Workflow</span>
              </div>
            </div>
          </div>

          {/* Col 2: Citizen Services & Quick Links */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <FileText className="h-4 w-4 text-teal-400" />
              {t('footer.col2_title', 'Citizen Services & Manuals')}
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <Link
                  href="/citizen"
                  className="hover:text-white transition-colors flex items-center justify-between group"
                >
                  <span>{t('footer.link_dashboard', 'Citizen Home & Claims Overview')}</span>
                  <span className="text-slate-600 group-hover:text-slate-300">→</span>
                </Link>
              </li>
              <li>
                <Link
                  href="/citizen/family"
                  className="hover:text-white transition-colors flex items-center justify-between group"
                >
                  <span>{t('footer.link_family', 'PAF Family & Asset Census')}</span>
                  <span className="text-slate-600 group-hover:text-slate-300">→</span>
                </Link>
              </li>
              <li className="pt-1 border-t border-slate-800">
                <Link
                  href="/citizen/manual"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 transition-colors flex items-center justify-between group font-semibold"
                >
                  <span className="flex items-center gap-1.5">
                    <span>Citizen User Manual (5 Guides)</span>
                    <ExternalLink className="h-3 w-3" />
                  </span>
                  <span className="text-emerald-600 group-hover:text-emerald-300">↗</span>
                </Link>
              </li>
              <li className="pl-3 space-y-1 text-[11px] text-slate-400">
                <div>
                  <Link
                    href="/citizen/manual/form-i-claims"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors block"
                  >
                    • Form-I Land Compensation Claims
                  </Link>
                </div>
                <div>
                  <Link
                    href="/citizen/manual/employment-nomination"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors block"
                  >
                    • Form-A &amp; V Employment Nomination
                  </Link>
                </div>
                <div>
                  <Link
                    href="/citizen/manual/paf-census"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors block"
                  >
                    • PAF Census &amp; Digital Card
                  </Link>
                </div>
                <div>
                  <Link
                    href="/citizen/manual/compensation-tracking"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors block"
                  >
                    • Compensation Award &amp; DBT Tracking
                  </Link>
                </div>
                <div>
                  <Link
                    href="/citizen/manual/grievances-objections"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors block"
                  >
                    • 21-Day Public Notices &amp; Objections
                  </Link>
                </div>
              </li>
              <li className="pt-1 border-t border-slate-800">
                <a
                  href={citizenConfig.statutory.cpgramsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white transition-colors flex items-center justify-between group"
                >
                  <span className="flex items-center gap-1">
                    {t('footer.link_cpgrams', 'Central Grievance Portal (CPGRAMS)')}
                    <ExternalLink className="h-3 w-3 text-slate-500" />
                  </span>
                  <span className="text-slate-600 group-hover:text-slate-300">↗</span>
                </a>
              </li>
              <li>
                <a
                  href={citizenConfig.links.rnrPolicy}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white transition-colors flex items-center justify-between group"
                >
                  <span className="flex items-center gap-1">
                    {t('footer.link_rnr', 'CIL R&R Policy Guidelines')}
                    <ExternalLink className="h-3 w-3 text-slate-500" />
                  </span>
                  <span className="text-slate-600 group-hover:text-slate-300">↗</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Colliery Land Office Contact */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <MapPin className="h-4 w-4 text-amber-400" />
              {t('footer.col3_title', 'Colliery Land Office')}
            </h3>
            <div className="space-y-2.5 text-xs text-slate-400">
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                <p className="leading-snug">
                  {citizenConfig.contact.headquartersAddress} – {citizenConfig.contact.pincode}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <a
                  href={`tel:${citizenConfig.contact.landOfficePhone.replace(/[^0-9+]/g, '')}`}
                  className="hover:text-white transition-colors font-mono"
                >
                  {citizenConfig.contact.landOfficePhone}
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <a
                  href={`mailto:${citizenConfig.contact.landOfficeEmail}`}
                  className="hover:text-white transition-colors"
                >
                  {citizenConfig.contact.landOfficeEmail}
                </a>
              </div>
            </div>
          </div>

          {/* Col 4: DPDP Act 2023 Compliance & Legal */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-purple-400" />
              {t('footer.col4_title', 'DPDP Act 2023 Compliance')}
            </h3>
            <div className="rounded-lg border border-purple-500/20 bg-purple-950/20 p-3 text-[11px] text-slate-300 leading-relaxed space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-purple-300">
                <Lock className="h-3.5 w-3.5 text-purple-400" />
                <span>Statutory Data Privacy Safeguards</span>
              </div>
              <p className="text-[10.5px] text-slate-400">
                {citizenConfig.statutory.dpdpNotice}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-1">
              <span className="hover:text-white cursor-pointer transition-colors underline-offset-2 hover:underline">
                {t('footer.privacy_policy', 'Privacy Policy')}
              </span>
              <span>•</span>
              <span className="hover:text-white cursor-pointer transition-colors underline-offset-2 hover:underline">
                {t('footer.terms_of_service', 'Terms of Service')}
              </span>
              <span>•</span>
              <span className="hover:text-white cursor-pointer transition-colors underline-offset-2 hover:underline">
                {t('footer.citizen_charter', 'Citizen Charter')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* TIER 3: Bottom Legal, Copyright & Attribution Bar */}
      <div className="border-t border-slate-800 bg-slate-950 px-4 py-4 sm:px-6 lg:px-8 text-[11px] text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div>
            <p>
              © {currentYear} {citizenConfig.company.nameEn}, {citizenConfig.company.govtOfIndiaEn}. All Rights Reserved.
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Content owned, updated and maintained by Land &amp; Revenue Department, {citizenConfig.company.nameEn}.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-400">
            <span>{citizenConfig.statutory.stqcCompliance}</span>
            <span>•</span>
            <span className="font-mono">v{citizenConfig.portal.version}</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
