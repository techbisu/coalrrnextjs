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
    const dependencies = React.useMemo(() => {
      const deps: Record<string, any> = {}
      if (!ignoreCascade) {
        if (stateLgd) deps.state_lgd = stateLgd
        if (districtLgd) deps.district_lgd = districtLgd
        if (blockLgd) deps.block_lgd = blockLgd
        if (projCd) deps.proj_cd = projCd
      }
      const valueArr = Array.isArray(value) ? value : (value ? [value] : [])
      if (valueArr.length > 0) {
        deps.values = valueArr
      }
      return deps
    }, [ignoreCascade, stateLgd, districtLgd, blockLgd, projCd, value])

    const { data, isLoading, error } = useMasterLookup({
      masterName: 'mouza',
      dependencies,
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
        onBlur={onBlur}
        placeholder={placeholder}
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
