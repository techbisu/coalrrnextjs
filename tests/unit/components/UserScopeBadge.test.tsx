import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { UserScopeBadge } from '@/shared/components/coalrr/UserScopeBadge'
import type { UserScopeDetails } from '@/core/authorization/services/UserScopeService'

describe('UserScopeBadge', () => {
  it('renders nothing when scope is null and user is null', () => {
    const { container } = render(<UserScopeBadge scope={null} user={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders Unit level badge with Area Name & Unit Name', () => {
    const unitScope: UserScopeDetails = {
      scope_level: 'UNIT',
      area_name: 'Sodpur Area',
      unit_name: 'Bejdih Colliery',
      display_text: 'Sodpur Area • Bejdih Colliery',
      badge_label: 'Sodpur Area • Bejdih Colliery',
      sub_label: 'Sodpur Area',
    }

    render(<UserScopeBadge scope={unitScope} />)
    expect(screen.getByText('Sodpur Area')).toBeInTheDocument()
    expect(screen.getByText('Bejdih Colliery')).toBeInTheDocument()
    expect(screen.getByText('Unit')).toBeInTheDocument()
  })

  it('renders Area level badge with Area Name', () => {
    const areaScope: UserScopeDetails = {
      scope_level: 'AREA',
      area_name: 'Sodpur Area',
      display_text: 'Sodpur Area',
      badge_label: 'Sodpur Area',
    }

    render(<UserScopeBadge scope={areaScope} />)
    expect(screen.getByText('Sodpur Area')).toBeInTheDocument()
    expect(screen.getByText('Area')).toBeInTheDocument()
  })

  it('renders HQ level badge with Headquarters (HQ)', () => {
    const hqScope: UserScopeDetails = {
      scope_level: 'HQ',
      display_text: 'Headquarters (HQ)',
      badge_label: 'ECL Corporate HQ',
    }

    render(<UserScopeBadge scope={hqScope} />)
    expect(screen.getByText('Headquarters (HQ)')).toBeInTheDocument()
    expect(screen.getByText('HQ')).toBeInTheDocument()
  })

  it('renders Board level badge with Board Office', () => {
    const boardScope: UserScopeDetails = {
      scope_level: 'BOARD',
      display_text: 'Board Office',
      badge_label: 'Board Office',
      is_board: true,
    }

    render(<UserScopeBadge scope={boardScope} />)
    expect(screen.getByText('Board Office')).toBeInTheDocument()
    expect(screen.getByText('Board')).toBeInTheDocument()
  })

  it('renders Super Admin badge with Corporate HQ', () => {
    const adminScope: UserScopeDetails = {
      scope_level: 'SYSTEM',
      display_text: 'Corporate HQ',
      badge_label: 'Corporate HQ',
      is_super_admin: true,
    }

    render(<UserScopeBadge scope={adminScope} />)
    expect(screen.getByText('Corporate HQ')).toBeInTheDocument()
    expect(screen.getByText('All Scopes')).toBeInTheDocument()
  })

  it('renders in compact layout for dropdown and mobile', () => {
    const unitScope: UserScopeDetails = {
      scope_level: 'UNIT',
      area_name: 'Sodpur Area',
      unit_name: 'Bejdih Colliery',
      display_text: 'Sodpur Area • Bejdih Colliery',
      badge_label: 'Sodpur Area • Bejdih Colliery',
      sub_label: 'Sodpur Area',
    }

    render(<UserScopeBadge scope={unitScope} compact />)
    expect(screen.getByText('Sodpur Area • Bejdih Colliery')).toBeInTheDocument()
    expect(screen.getByText('Unit')).toBeInTheDocument()
  })
})
