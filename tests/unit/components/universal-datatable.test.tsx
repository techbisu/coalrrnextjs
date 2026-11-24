import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { UniversalDataTable, UniversalColumn } from '@/shared/components/coalrr/UniversalDataTable';

interface TestItem {
  id: string;
  plot_number: string;
  land_type: string;
  gross_area: number;
  net_area: number;
}

describe('UniversalDataTable column ordering and responsiveness', () => {
  const columns: UniversalColumn<TestItem>[] = [
    {
      key: 'plot_number',
      header: 'Plot No. & Mouza',
      weight: 1.0,
      render: (r) => <span>{r.plot_number}</span>,
    },
    {
      key: 'land_type',
      header: 'Land Type',
      weight: 1.2,
      render: (r) => <span>{r.land_type}</span>,
    },
    {
      key: 'gross_area',
      header: 'Gross Area',
      weight: 1.4,
      render: (r) => <span>{r.gross_area} Ac</span>,
    },
    {
      key: 'net_area',
      header: 'Net Area',
      weight: 1.8,
      render: (r) => <span>{r.net_area} Ac</span>,
    },
  ];

  const mockData: TestItem[] = [
    {
      id: 'item-1',
      plot_number: 'Plot 42 (Mouza A)',
      land_type: 'Agricultural',
      gross_area: 5.5,
      net_area: 4.0,
    },
  ];

  it('preserves the declared column order with Plot No. & Mouza in the first position', () => {
    render(
      <UniversalDataTable
        columns={columns}
        data={mockData}
        getRowId={(r) => r.id}
        searchable={false}
      />
    );

    // Get all column headers in the table
    const headerCells = screen.getAllByRole('columnheader');
    
    // First header must be 'Plot No. & Mouza'
    expect(headerCells[0].textContent).toContain('Plot No. & Mouza');
    expect(headerCells[1].textContent).toContain('Land Type');
    expect(headerCells[2].textContent).toContain('Gross Area');
    expect(headerCells[3].textContent).toContain('Net Area');
  });

  it('renders table data rows correctly under their respective columns', () => {
    render(
      <UniversalDataTable
        columns={columns}
        data={mockData}
        getRowId={(r) => r.id}
        searchable={false}
      />
    );

    expect(screen.getByText('Plot 42 (Mouza A)')).toBeDefined();
    expect(screen.getByText('Agricultural')).toBeDefined();
    expect(screen.getByText('5.5 Ac')).toBeDefined();
    expect(screen.getByText('4 Ac')).toBeDefined();
  });
});
