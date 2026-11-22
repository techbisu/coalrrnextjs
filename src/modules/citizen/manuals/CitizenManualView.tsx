'use client'

import React, { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FileText,
  Briefcase,
  Users,
  CreditCard,
  HelpCircle,
  Printer,
  Search,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Info,
  CheckCircle2,
  ChevronRight,
  Phone,
  BookOpen,
  Menu,
  X,
  Share2,
  Check,
  Clock,
  Landmark,
  Scale,
} from 'lucide-react'
import { citizenConfig } from '@/core/config/citizen.config'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { cn } from '@/lib/utils'
import {
  CitizenManualItem,
  CitizenManualSlug,
  ManualSection,
  ManualStep,
} from './types'
import {
  getAllCitizenManuals,
  getCitizenManualBySlug,
} from './citizenManualData'

interface CitizenManualViewProps {
  initialSlug?: CitizenManualSlug
  citizen?: {
    full_name?: string | null
    pan_last4?: string | null
    kyc_status?: string | null
  } | null
}

const ICON_MAP = {
  FileText,
  Briefcase,
  Users,
  CreditCard,
  HelpCircle,
}

export function CitizenManualView({
  initialSlug = 'form-i-claims',
  citizen,
}: CitizenManualViewProps) {
  const router = useRouter()
  const [activeSlug, setActiveSlug] = useState<CitizenManualSlug>(initialSlug)
  const [searchQuery, setSearchQuery] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [activeSectionId, setActiveSectionId] = useState<string>('')

  const allManuals = useMemo(() => getAllCitizenManuals(), [])
  const currentManual: CitizenManualItem = useMemo(() => {
    return getCitizenManualBySlug(activeSlug) || allManuals[0]
  }, [activeSlug, allManuals])

  // Sync active slug if initialSlug changes from URL
  useEffect(() => {
    if (initialSlug && initialSlug !== activeSlug) {
      setActiveSlug(initialSlug)
    }
  }, [initialSlug])

  // Track active section for table of contents
  useEffect(() => {
    const handleScroll = () => {
      const sections = currentManual.sections
      for (const section of sections) {
        const el = document.getElementById(section.id)
        if (el) {
          const rect = el.getBoundingClientRect()
          if (rect.top <= 140 && rect.bottom >= 140) {
            setActiveSectionId(section.id)
            break
          }
        }
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [currentManual])

  const handleManualSelect = (slug: CitizenManualSlug) => {
    setActiveSlug(slug)
    setMobileMenuOpen(false)
    window.history.pushState(null, '', `/citizen/manual/${slug}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Filter sections when user searches
  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return currentManual.sections
    const q = searchQuery.toLowerCase().trim()
    return currentManual.sections.filter((sec) => {
      const matchTitle = sec.title.toLowerCase().includes(q)
      const matchLead = sec.lead?.toLowerCase().includes(q)
      const matchParagraphs = sec.paragraphs?.some((p) => p.toLowerCase().includes(q))
      const matchSteps = sec.steps?.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.bullets?.some((b) => b.toLowerCase().includes(q))
      )
      const matchFaq = sec.faq?.some(
        (f) => f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)
      )
      return matchTitle || matchLead || matchParagraphs || matchSteps || matchFaq
    })
  }, [currentManual, searchQuery])

  const handlePrint = () => {
    window.print()
  }

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      const url = `${window.location.origin}/citizen/manual/${activeSlug}`
      navigator.clipboard.writeText(url)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    }
  }

  const CurrentIcon = ICON_MAP[currentManual.iconName] || FileText

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-foreground">
      {/* Print-Only Header */}
      <div className="hidden print:block p-6 border-b border-black text-black">
        <div className="flex items-center justify-between pb-3 border-b border-gray-300">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-700">
              {citizenConfig.company.govtOfIndiaEn} • {citizenConfig.company.ministryNameEn}
            </p>
            <h1 className="text-xl font-bold text-black">{citizenConfig.company.nameEn}</h1>
            <p className="text-xs text-gray-600">{citizenConfig.company.subsidiaryText}</p>
          </div>
          <div className="text-right text-xs text-gray-600">
            <p className="font-semibold">{citizenConfig.portal.name}</p>
            <p>Official Statutory Citizen User Guide</p>
            <p>Helpline: {citizenConfig.contact.tollFreeHelpline}</p>
          </div>
        </div>
        <div className="pt-4">
          <p className="text-xs font-semibold uppercase text-emerald-800">{currentManual.badge}</p>
          <h2 className="text-2xl font-black text-black mt-0.5">{currentManual.title}</h2>
          <p className="text-xs text-gray-700 mt-1 italic">{currentManual.statutoryRef}</p>
        </div>
      </div>

      {/* Top Banner Navigation & Breadcrumbs (Screen Only) */}
      <div className="border-b border-border/80 bg-card/60 backdrop-blur-md sticky top-0 z-30 print:hidden">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            {/* Breadcrumb path */}
            <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
              <Link
                href="/citizen"
                className="hover:text-foreground transition-colors font-medium shrink-0 flex items-center gap-1"
              >
                <Landmark className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Citizen Portal</span>
              </Link>
              <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />
              <Link
                href="/citizen/manual"
                className="hover:text-foreground transition-colors font-medium shrink-0"
              >
                User Manual
              </Link>
              <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />
              <span className="font-semibold text-foreground truncate">
                {currentManual.shortTitle}
              </span>
            </div>

            {/* Quick Actions (Print, Share, Mobile Menu Toggle) */}
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrint}
                className="h-8 gap-1.5 text-xs font-medium border-border/80 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Print clean A4 reference guide"
              >
                <Printer className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                <span className="hidden sm:inline">Print Guide (A4)</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyLink}
                className="h-8 gap-1.5 text-xs font-medium border-border/80 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Copy link to this guide"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="hidden sm:inline">Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                    <span className="hidden sm:inline">Share</span>
                  </>
                )}
              </Button>

              {/* Mobile Menu Button */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden h-8 w-8 p-0"
                aria-label="Toggle Navigation Menu"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* ========================================================= */}
          {/* LEFT SIDEBAR: Application Switcher & Table of Contents */}
          {/* ========================================================= */}
          <aside
            className={cn(
              'lg:col-span-4 xl:col-span-3 space-y-6 print:hidden',
              mobileMenuOpen ? 'block' : 'hidden lg:block'
            )}
          >
            {/* Search Box */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search this guide…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs h-9 bg-card border-border/80 focus-visible:ring-emerald-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Application Switcher (All 5 Applications) */}
            <div className="rounded-xl border border-border/80 bg-card p-3 shadow-2xs space-y-1.5">
              <div className="px-2 py-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Citizen Applications
                </span>
                <Badge variant="outline" className="text-[10px] font-medium py-0 px-1.5 h-4">
                  5 Guides
                </Badge>
              </div>

              <div className="space-y-1">
                {allManuals.map((manual) => {
                  const Icon = ICON_MAP[manual.iconName] || FileText
                  const isSelected = manual.slug === activeSlug

                  return (
                    <button
                      key={manual.slug}
                      onClick={() => handleManualSelect(manual.slug)}
                      className={cn(
                        'w-full text-left rounded-lg p-2.5 transition-all flex items-start gap-3 group',
                        isSelected
                          ? 'bg-emerald-500/10 text-emerald-950 dark:text-emerald-100 border border-emerald-500/30 shadow-2xs font-semibold'
                          : 'hover:bg-muted/60 text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <div
                        className={cn(
                          'p-1.5 rounded-md shrink-0 transition-colors',
                          isSelected
                            ? 'bg-emerald-600 text-white dark:bg-emerald-500'
                            : 'bg-muted text-muted-foreground group-hover:text-foreground'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-semibold truncate leading-tight">
                            {manual.shortTitle}
                          </p>
                          {isSelected && (
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                          {manual.badge}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Table of Contents for Active Guide (Sticky Desktop) */}
            <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs sticky top-20 space-y-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Table of Contents
                </span>
                <span className="text-[10px] text-muted-foreground font-mono">
                  {currentManual.sections.length} Sections
                </span>
              </div>

              <nav className="space-y-1 max-h-[45vh] overflow-y-auto pr-1">
                {currentManual.tableOfContents.map((toc) => {
                  const isActive = activeSectionId === toc.id
                  return (
                    <a
                      key={toc.id}
                      href={`#${toc.id}`}
                      className={cn(
                        'block rounded-md px-2.5 py-1.5 text-xs transition-colors leading-snug',
                        isActive
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                      )}
                    >
                      {toc.title}
                    </a>
                  )
                })}
              </nav>

              {/* Statutory Assistance Box */}
              <div className="pt-3 border-t border-border/60">
                <div className="rounded-lg bg-emerald-950/10 dark:bg-emerald-950/40 border border-emerald-500/20 p-3 space-y-2">
                  <p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Need Assistance?
                  </p>
                  <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                    ECL Toll-Free Grievance Helpline is available Mon–Sat (09:30 AM – 05:30 PM).
                  </p>
                  <a
                    href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
                    className="block text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                  >
                    {citizenConfig.contact.tollFreeHelpline}
                  </a>
                </div>
              </div>
            </div>
          </aside>

          {/* ========================================================= */}
          {/* MAIN CONTENT AREA: Selected Manual Documentation */}
          {/* ========================================================= */}
          <main className="lg:col-span-8 xl:col-span-9 space-y-8">
            {/* Guide Header Banner */}
            <div className="rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-emerald-500/5 p-6 shadow-xs relative overflow-hidden">
              <div className="relative z-10 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-semibold py-0.5 px-2"
                  >
                    <Scale className="h-3 w-3 mr-1 inline" />
                    {currentManual.badge}
                  </Badge>

                  <Badge variant="outline" className="text-xs font-normal text-muted-foreground py-0.5 px-2">
                    <Clock className="h-3 w-3 mr-1 inline" />
                    {currentManual.readTimeMinutes} Min Read
                  </Badge>

                  <Badge variant="outline" className="text-xs font-mono text-muted-foreground py-0.5 px-2">
                    Code: {currentManual.applicationCode}
                  </Badge>
                </div>

                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-3">
                    <CurrentIcon className="h-7 w-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{currentManual.title}</span>
                  </h1>
                  <p className="mt-1 text-xs text-muted-foreground font-mono">
                    Statutory Backing: {currentManual.statutoryRef}
                  </p>
                </div>

                <p className="text-sm text-foreground/80 leading-relaxed max-w-3xl">
                  {currentManual.description}
                </p>

                {/* Quick Highlight Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  {currentManual.quickHighlights.map((hl, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border/70 bg-card/90 p-3 shadow-2xs"
                    >
                      <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">
                        {hl.label}
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5 truncate">
                        {hl.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Statutory Warning Alert Banner */}
            {currentManual.statutoryWarning && (
              <div
                className={cn(
                  'rounded-xl border p-4 shadow-2xs space-y-2',
                  currentManual.statutoryWarning.type === 'alert'
                    ? 'border-red-500/30 bg-red-500/10 text-red-950 dark:text-red-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-200'
                )}
              >
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                  <AlertTriangle
                    className={cn(
                      'h-4 w-4 shrink-0',
                      currentManual.statutoryWarning.type === 'alert'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    )}
                  />
                  <span>{currentManual.statutoryWarning.title}</span>
                </div>
                <p className="text-xs leading-relaxed opacity-90 pl-6">
                  {currentManual.statutoryWarning.content}
                </p>
                <p className="text-[10px] font-mono opacity-70 pl-6">
                  Governing Statute: {currentManual.statutoryWarning.lawAct}
                </p>
              </div>
            )}

            {/* Search Match Counter if Filtering */}
            {searchQuery && (
              <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground flex items-center justify-between">
                <span>
                  Showing <strong>{filteredSections.length}</strong> of{' '}
                  {currentManual.sections.length} sections matching &ldquo;{searchQuery}&rdquo;
                </span>
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                >
                  Clear Filter
                </button>
              </div>
            )}

            {/* Detailed Manual Sections */}
            <div className="space-y-8">
              {filteredSections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="rounded-xl border border-border/80 bg-card p-6 shadow-2xs space-y-5 scroll-mt-20 print:border-black print:shadow-none print:p-4 print:space-y-3"
                >
                  {/* Section Title & Badge */}
                  <div className="border-b border-border/60 pb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                      {section.title}
                    </h2>
                    {section.badge && (
                      <Badge
                        variant="secondary"
                        className="text-[10px] font-semibold py-0.5 px-2"
                      >
                        {section.badge}
                      </Badge>
                    )}
                  </div>

                  {/* Lead Text */}
                  {section.lead && (
                    <p className="text-sm font-medium text-foreground/90 leading-relaxed italic bg-muted/30 p-3 rounded-lg border-l-4 border-emerald-500">
                      {section.lead}
                    </p>
                  )}

                  {/* Body Paragraphs */}
                  {section.paragraphs && section.paragraphs.length > 0 && (
                    <div className="space-y-2.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {section.paragraphs.map((p, pIdx) => (
                        <p key={pIdx}>{p}</p>
                      ))}
                    </div>
                  )}

                  {/* Callout Box */}
                  {section.callout && (
                    <div
                      className={cn(
                        'rounded-xl border p-4 space-y-1.5',
                        section.callout.type === 'success'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                          : section.callout.type === 'warning'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-200'
                          : section.callout.type === 'alert'
                          ? 'border-red-500/30 bg-red-500/10 text-red-950 dark:text-red-200'
                          : 'border-blue-500/30 bg-blue-500/10 text-blue-950 dark:text-blue-200'
                      )}
                    >
                      <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                        <Info className="h-4 w-4 shrink-0" />
                        <span>{section.callout.title}</span>
                      </div>
                      <p className="text-xs leading-relaxed opacity-90 pl-6">
                        {section.callout.message}
                      </p>
                      {section.callout.statutoryRef && (
                        <p className="text-[10px] font-mono opacity-70 pl-6">
                          Reference: {section.callout.statutoryRef}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Step-by-Step Flow Cards */}
                  {section.steps && section.steps.length > 0 && (
                    <div className="space-y-3 pt-1">
                      {section.steps.map((step, sIdx) => (
                        <div
                          key={sIdx}
                          className="rounded-xl border border-border/70 bg-muted/20 p-4 transition-all hover:border-emerald-500/30 space-y-2"
                        >
                          <div className="flex items-start gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white shadow-xs">
                              {step.stepNumber}
                            </span>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-bold text-foreground">
                                {step.title}
                              </h3>
                              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                                {step.description}
                              </p>
                            </div>
                          </div>

                          {/* Bullets */}
                          {step.bullets && step.bullets.length > 0 && (
                            <ul className="pl-10 space-y-1 text-xs text-muted-foreground list-disc">
                              {step.bullets.map((b, bIdx) => (
                                <li key={bIdx} className="leading-relaxed">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Pro Tips */}
                          {step.tips && (
                            <div className="ml-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>
                                <strong>Tip:</strong> {step.tips}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tables */}
                  {section.tables && section.tables.length > 0 && (
                    <div className="space-y-4 pt-1 overflow-x-auto">
                      {section.tables.map((tbl, tIdx) => (
                        <div
                          key={tIdx}
                          className="rounded-xl border border-border/80 overflow-hidden shadow-2xs"
                        >
                          {tbl.caption && (
                            <div className="bg-muted/50 px-4 py-2 text-xs font-semibold text-foreground/80 border-b border-border/60">
                              {tbl.caption}
                            </div>
                          )}
                          <table className="w-full text-left text-xs">
                            <thead className="bg-muted text-muted-foreground uppercase tracking-wider text-[10px] font-bold border-b border-border/60">
                              <tr>
                                {tbl.headers.map((h, hIdx) => (
                                  <th key={hIdx} className="px-4 py-2.5">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50 bg-card">
                              {tbl.rows.map((r, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className="hover:bg-muted/30 transition-colors"
                                >
                                  {r.map((c, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="px-4 py-2.5 text-foreground/90 font-medium leading-relaxed"
                                    >
                                      {c}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Frequently Asked Questions */}
                  {section.faq && section.faq.length > 0 && (
                    <div className="space-y-3 pt-2">
                      {section.faq.map((item, fIdx) => (
                        <div
                          key={fIdx}
                          className="rounded-xl border border-border/70 bg-muted/10 p-4 space-y-1.5"
                        >
                          <p className="text-xs sm:text-sm font-bold text-foreground flex items-start gap-2">
                            <HelpCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{item.question}</span>
                          </p>
                          <p className="text-xs text-muted-foreground leading-relaxed pl-6">
                            {item.answer}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* Bottom Navigation Switcher */}
            <div className="border-t border-border/80 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
              <Link
                href="/citizen"
                className="text-xs font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
              >
                <Landmark className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Return to Citizen Portal Dashboard</span>
              </Link>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrint}
                  className="h-8 gap-1.5 text-xs font-medium"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print This Guide</span>
                </Button>

                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    // Navigate to next manual in sequence
                    const currentIndex = allManuals.findIndex((m) => m.slug === activeSlug)
                    const nextIndex = (currentIndex + 1) % allManuals.length
                    handleManualSelect(allManuals[nextIndex].slug)
                  }}
                  className="h-8 gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <span>Next Guide</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
