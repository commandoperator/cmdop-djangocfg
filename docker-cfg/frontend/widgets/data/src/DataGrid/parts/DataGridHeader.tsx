'use client';

import * as React from 'react';
import { useAppT } from '@djangocfg/i18n';
import { cn } from '@djangocfg/ui-core/lib';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

import { useDataGridContext } from '../context/DataGridContext';

export function DataGridHeader() {
  const { columns, selectionMode, selectAllVisible, isSelected, rows, getRowId, stickyHeader } =
    useDataGridContext();
  const t = useAppT();

  const allVisibleSelected = rows.length > 0 && rows.every((r) => isSelected(getRowId(r)));

  return (
    <thead
      className={cn(
        '[&_tr]:border-b',
        stickyHeader && 'sticky top-0 z-10 bg-background'
      )}
    >
      <tr className="border-b transition-colors hover:bg-muted/50">
        {selectionMode === 'multiple' && (
          <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-10">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={selectAllVisible}
              className="h-4 w-4 rounded border-border accent-primary"
              aria-label={t('ui.table.selectAll')}
            />
          </th>
        )}
        {selectionMode === 'single' && <th className="w-10" />}
        {columns.map((col) => (
          <DataGridHeaderCell key={col.key} column={col} />
        ))}
      </tr>
      <DataGridFilterRow />
    </thead>
  );
}
DataGridHeader.displayName = 'DataGridHeader';

function DataGridHeaderCell({ column }: { column: { key: string; header: React.ReactNode; sortable?: boolean; align?: 'left' | 'center' | 'right'; width?: string | number; minWidth?: string | number; maxWidth?: string | number } }) {
  const { sort, setSort } = useDataGridContext();
  const isSorted = sort.key === column.key;

  const style: React.CSSProperties = {};
  if (column.width) style.width = column.width;
  if (column.minWidth) style.minWidth = column.minWidth;
  if (column.maxWidth) style.maxWidth = column.maxWidth;

  return (
    <th
      className={cn(
        'h-10 px-2 text-left align-middle font-medium text-muted-foreground',
        column.align === 'center' && 'text-center',
        column.align === 'right' && 'text-right',
        column.sortable && 'select-none'
      )}
      style={style}
      aria-sort={column.sortable ? (isSorted && sort.direction === 'asc' ? 'ascending' : isSorted && sort.direction === 'desc' ? 'descending' : 'none') : undefined}
      data-sort={isSorted ? sort.direction : undefined}
    >
      {column.sortable ? (
        <button
          type="button"
          onClick={() => setSort(column.key)}
          className={cn(
            '-mx-1 inline-flex w-[calc(100%+0.5rem)] items-center gap-1 rounded-sm px-1 py-1 font-[inherit]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            column.align === 'center' && 'justify-center',
            column.align === 'right' && 'justify-end',
          )}
        >
          {column.header}
          <span aria-hidden="true" className="inline-flex text-muted-foreground/60">
            {isSorted && sort.direction === 'asc' && <ArrowUp className="h-3.5 w-3.5" />}
            {isSorted && sort.direction === 'desc' && <ArrowDown className="h-3.5 w-3.5" />}
            {(!isSorted || !sort.direction) && <ArrowUpDown className="h-3.5 w-3.5" />}
          </span>
        </button>
      ) : column.header}
    </th>
  );
}

function DataGridFilterRow() {
  const { columns, filters, setFilter, selectionMode } = useDataGridContext();
  const t = useAppT();
  const hasFilterable = columns.some((c) => c.filterable);

  if (!hasFilterable) return null;

  return (
    <tr className="border-b transition-colors">
      {selectionMode !== 'none' && <td className="p-2" />}
      {columns.map((col) => (
        <td key={col.key} className="p-2">
          {col.filterable ? (
            <input
              type="text"
              value={filters[col.key] ?? ''}
              onChange={(e) => setFilter(col.key, e.target.value)}
              placeholder={t('ui.table.filter')}
              aria-label={typeof col.header === 'string' ? `${t('ui.table.filter')}: ${col.header}` : t('ui.table.filter')}
              className={cn(
                'w-full rounded-sm border border-input bg-background px-2 py-1 text-xs',
                'placeholder:text-muted-foreground',
                'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
              )}
            />
          ) : (
            <span />
          )}
        </td>
      ))}
    </tr>
  );
}
