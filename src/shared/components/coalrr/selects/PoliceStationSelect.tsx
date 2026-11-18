'use client'

import * as React from 'react'
import { Combobox, ComboboxOption } from '@/shared/components/ui/combobox'
import { useMasterLookup } from '@/shared/hooks/useMasterLookup'

export interface PoliceStationSelectProps {
  stateLgd?: string | number | string[]
  districtLgd?: string | number | string[]
  value?: string | string[]
  onChange?: (value: string | string[], option?: ComboboxOption | ComboboxOption[]) => void
  ignoreCascade?: boolean
  showAllOption?: boolean
  isMulti?: boolean
  placeholder?: string
  disabled?: boolean
  className?: string
  excludeValues?: string[]
}

export function PoliceStationSelect({
  stateLgd,
  districtLgd,
  value,
  onChange,
  ignoreCascade = false,
  showAllOption = false,
  isMulti = false,
  placeholder = '— Select Police Station —',
  disabled = false,
  className,
  excludeValues = [],
}: PoliceStationSelectProps) {
  const dependencies = React.useMemo(() => {
    const deps: Record<string, any> = {}
    if (!ignoreCascade) {
      if (stateLgd) deps.state_lgd = stateLgd
      if (districtLgd) deps.district_lgd = districtLgd
    }
    if (value) {
      deps.values = Array.isArray(value) ? value : [value]
    }
    return deps
  }, [ignoreCascade, stateLgd, districtLgd, value])

  const { data, isLoading, error } = useMasterLookup({
    masterName: 'ps',
    dependencies,
  })

  const options = React.useMemo(() => {
    const raw = (data?.options || []).filter(
      (opt) => !excludeValues.includes(String(opt.value))
    )

    if (showAllOption && !isMulti) {
      return [{ value: 'ALL', label: 'All Police Stations' }, ...raw]
    }

    return raw
  }, [data?.options, excludeValues, showAllOption, isMulti])

  // Resolve matching option if value was provided as a string name (e.g. "Jamuria PS" or "Raniganj")
  const resolvedValue = React.useMemo(() => {
    if (!value || (Array.isArray(value) && value.length === 0)) return value
    const vStr = Array.isArray(value) ? String(value[0]) : String(value)
    if (!vStr) return value

    // If options contain exact value (LGD), use it
    if (options.some((o) => String(o.value) === vStr)) {
      return value
    }

    // Match by name or label if passed as name
    const clean = vStr.trim().toLowerCase().replace(/\s*ps\b/i, '').trim()
    const found = options.find((o) => {
      const psEn = String(o.data?.ps_en || '').toLowerCase()
      const label = String(o.label || '').toLowerCase()
      return psEn === clean || label.includes(clean)
    })

    return found ? (Array.isArray(value) ? [found.value] : found.value) : value
  }, [options, value])

  return (
    <Combobox
      options={options}
      value={resolvedValue}
      onChange={onChange}
      placeholder={
        !districtLgd && !ignoreCascade
          ? '— Select District First —'
          : placeholder
      }
      isLoading={isLoading}
      disabled={disabled || (!ignoreCascade && !districtLgd) || !!error}
      className={className}
      isMulti={isMulti}
    />
  )
}
