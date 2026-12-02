'use client'

import * as React from 'react'
import { Combobox, ComboboxOption } from '@/shared/components/ui/combobox'
import { useMasterLookup } from '@/shared/hooks/useMasterLookup'
import { formatMouzaWithJl } from '@/shared/utils/plot.utils'

export interface MouzaSelectProps {
  stateLgd?: string | number | string[]
  districtLgd?: string | number | string[]
  blockLgd?: string | number | string[]
  projCd?: string
  mouzaLgd?: string | number | Array<string | number>
  value?: string | number | (string | number)[] | null
  onChange?: (value: string | string[], option?: ComboboxOption | ComboboxOption[]) => void
  onBlur?: () => void
  name?: string
  id?: string
  ignoreCascade?: boolean
  showAllOption?: boolean
  isMulti?: boolean
  placeholder?: string
  disabled?: boolean
  className?: string
  excludeValues?: string[]
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-describedby'?: string
}

export const MouzaSelect = React.forwardRef<HTMLButtonElement, MouzaSelectProps>(
  function MouzaSelect(
    {
      stateLgd,
      districtLgd,
      blockLgd,
      projCd,
      mouzaLgd,
      value,
      onChange,
      onBlur,
      name,
      id,
      ignoreCascade = false,
      showAllOption = false,
      isMulti = false,
      placeholder = 'Select Mouza...',
      disabled = false,
      className,
      excludeValues = [],
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedBy,
    }: MouzaSelectProps,
    _ref
  ) {
    const [searchQuery, setSearchQuery] = React.useState('')
    const [debouncedSearch, setDebouncedSearch] = React.useState('')

    React.useEffect(() => {
      const handler = setTimeout(() => {
        setDebouncedSearch(searchQuery)
      }, 250)
      return () => clearTimeout(handler)
    }, [searchQuery])

    const trimmedSearch = debouncedSearch.trim()
    const isSearchActive =
      trimmedSearch.length >= 2 || (trimmedSearch.length > 0 && !isNaN(Number(trimmedSearch)))

    const hasMouzaFilter = Array.isArray(mouzaLgd)
      ? mouzaLgd.length > 0
      : Boolean(mouzaLgd)

    const dependencies = React.useMemo(() => {
      const deps: Record<string, any> = {}
      if (!ignoreCascade) {
        if (stateLgd) deps.state_lgd = stateLgd
        if (districtLgd) deps.district_lgd = districtLgd
        if (blockLgd) deps.block_lgd = blockLgd
        if (projCd) deps.proj_cd = projCd
        if (hasMouzaFilter) deps.mouza_lgd = mouzaLgd
      }
      if (isSearchActive) {
        deps.q = trimmedSearch
      }
      const valueArr = Array.isArray(value) ? value : (value ? [value] : [])
      if (valueArr.length > 0) {
        deps.values = valueArr
      }
      return deps
    }, [ignoreCascade, stateLgd, districtLgd, blockLgd, projCd, mouzaLgd, hasMouzaFilter, isSearchActive, trimmedSearch, value])

    const hasPreselectedValue = Boolean(value !== null && value !== undefined && value !== '')
    const hasParentCascade = !ignoreCascade && Boolean(
      blockLgd || districtLgd || stateLgd || projCd || hasMouzaFilter
    )
    const shouldEnableLookup = isSearchActive || hasPreselectedValue || hasParentCascade

    const { data, isLoading, error } = useMasterLookup({
      masterName: 'mouza',
      dependencies,
      enabled: shouldEnableLookup,
    })

    const options = React.useMemo(() => {
      let raw = (data?.options || [])
        .filter((opt) => !excludeValues.includes(String(opt.value)))
        .map((opt) => {
          const mouzaName =
            opt.data?.mouza_en ||
            opt.data?.name ||
            (typeof opt.label === 'string' ? opt.label.split(' | ')[0] : opt.label)
          const jlNo = opt.data?.jl_no
          const formattedLabel = formatMouzaWithJl(mouzaName, jlNo)

          return {
            ...opt,
            label: formattedLabel && formattedLabel !== '—' ? formattedLabel : opt.label,
          }
        })

      if (showAllOption && !isMulti) {
        return [{ value: 'ALL', label: 'All Mouzas' }, ...raw]
      }

      return raw
    }, [data?.options, excludeValues, showAllOption, isMulti])

    const normalizedValue = React.useMemo(() => {
      if (value === null || value === undefined) return undefined
      if (Array.isArray(value)) return value.map(String)
      return String(value)
    }, [value])

    return (
      <Combobox
        id={id}
        name={name}
        options={options}
        value={normalizedValue}
        onChange={onChange}
        onSearch={setSearchQuery}
        onBlur={onBlur}
        placeholder={placeholder || 'Search Mouza by name, JL No, or LGD...'}
        emptyText={
          isSearchActive
            ? 'No mouza found matching your search.'
            : hasParentCascade
              ? 'No mouza found for the selected filter.'
              : 'Type at least 2 characters or digits to search Mouza...'
        }
        isLoading={isLoading}
        disabled={disabled || !!error}
        className={className}
        isMulti={isMulti}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
      />
    )
  }
)
