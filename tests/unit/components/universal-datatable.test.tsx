import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { DataTable, type Column } from '@/shared/components/coalrr';

interface TestItem {
  id: string;
  plot_number: string;
  land_type: string;
  gross_area: number;
  net_area: number;
}

describe('DataTable column ordering and responsiveness', () => {
  const columns: Column<TestItem>[] = [
    {
      key: 'plot_number',
      header: 'Plot No. & Mouza',
      priority: 1,
      render: (r) => <span>{r.plot_number}</span>,
    },
    {
      key: 'land_type',
      header: 'Land Type',
      priority: 1,
      render: (r) => <span>{r.land_type}</span>,
    },
    {
      key: 'gross_area',
      header: 'Gross Area',
      priority: 2,
      render: (r) => <span>{r.gross_area} Ac</span>,
    },
    {
      key: 'net_area',
      header: 'Net Area',
      priority: 3,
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
      <DataTable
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

  it('keeps columns without an explicit priority visible at every viewport', () => {
    const cols: Column<TestItem>[] = [
      { key: 'plot_number', header: 'Plot', render: (r) => <span>{r.plot_number}</span> },
      { key: 'land_type', header: 'Type', render: (r) => <span>{r.land_type}</span> },
    ];

    render(
      <DataTable
        columns={cols}
        data={mockData}
        getRowId={(r) => r.id}
        searchable={false}
      />
    );

    // A missing `priority` must not hide the column: cells and headers stay visible.
    for (const cell of [...screen.getAllByRole('columnheader'), ...screen.getAllByRole('cell')]) {
      expect(cell.className).not.toMatch(/hidden/);
    }
    expect(screen.getByText('Agricultural')).toBeDefined();
  });

  it('hides a prioritized column only below its breakpoint', () => {
    const cols: Column<TestItem>[] = [
      { key: 'plot_number', header: 'Plot', priority: 3, render: (r) => <span>{r.plot_number}</span> },
    ];

    render(
      <DataTable
        columns={cols}
        data={mockData}
        getRowId={(r) => r.id}
        searchable={false}
      />
    );

    const header = screen.getAllByRole('columnheader')[0];
    expect(header.className).toMatch(/\bhidden\b/);
    expect(header.className).toContain('lg:table-cell');
    expect(header.className).not.toContain('lg:hidden');
  });

  it('renders table data rows correctly under their respective columns', () => {
    render(
      <DataTable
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
