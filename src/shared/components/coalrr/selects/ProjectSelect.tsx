'use client'

import * as React from 'react'
import { Combobox, ComboboxOption } from '@/shared/components/ui/combobox'
import { useQuery } from '@tanstack/react-query'

export interface ProjectSelectProps {
  areaCd?: string
  mineCd?: string
  lockedOnly?: boolean
  value?: string | string[] | null
  onChange?: (value: string | string[], option?: ComboboxOption | ComboboxOption[]) => void
  onBlur?: () => void
  name?: string
  id?: string
  ignoreScope?: boolean
  showAllOption?: boolean
  isMulti?: boolean
  placeholder?: string
  disabled?: boolean
  className?: string
  excludeValues?: string[]
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-describedby'?: string
}

async function fetchProjects() {
  const r = await fetch('/api/projects?pageSize=100')
  if (!r.ok) throw new Error('Failed to load projects')
  const json = await r.json()
  if (Array.isArray(json)) return json
  if (json && Array.isArray(json.data)) return json.data
  return []
}

export const ProjectSelect = React.forwardRef<HTMLButtonElement, ProjectSelectProps>(
  function ProjectSelect(
    {
      areaCd,
      mineCd,
      lockedOnly = false,
      value,
      onChange,
      onBlur,
      name,
      id,
      ignoreScope = false,
      showAllOption = false,
      isMulti = false,
      placeholder = 'Select Mining Project...',
      disabled = false,
      className,
      excludeValues = [],
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedBy,
    }: ProjectSelectProps,
    _ref
  ) {
    const { data: projects, isLoading, error } = useQuery({
      queryKey: ['projects'],
      queryFn: fetchProjects,
    })

    const options = React.useMemo(() => {
      let raw = (projects || [])
        .filter((p: any) => {
          if (lockedOnly && !p.isLocked) return false
          if (areaCd && p.area_cd !== areaCd) return false
          if (mineCd && p.mine_cd !== mineCd && !(p.mine_cds || []).includes(mineCd)) return false
          if (excludeValues.includes(String(p.id ?? p.proj_cd ?? p.projCd ?? ''))) return false
          return true
        })
        .map((p: any) => {
          const val = String(p.id ?? p.proj_cd ?? p.projCd ?? '')
          const label = [p.name ?? p.projNm, p.ecl_proj_cd ?? p.proj_cd ?? p.projCd].filter(Boolean).join(' | ')
          return {
            value: val,
            label: label || val,
            data: p,
          }
        })

      if (showAllOption && !isMulti) {
        return [{ value: 'ALL', label: 'All Mining Projects' }, ...raw]
      }

      return raw
    }, [projects, excludeValues, showAllOption, isMulti, lockedOnly, areaCd, mineCd])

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
