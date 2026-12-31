'use client';

import * as React from 'react';
import { useAppT, useI18n } from '@djangocfg/i18n';
import { Link } from '@djangocfg/ui-core/components';
import { cn, formatNumber } from '@djangocfg/ui-core/lib';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

import { useDataGridContext } from '../context/DataGridContext';

export function DataGridPagination() {
  const { pagination, setPage, setPageSize, totalRows, pageCount, pageSizeOptions } =
    useDataGridContext();
  const t = useAppT();
  const { locale } = useI18n();

  const start = totalRows === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const end = Math.min(pagination.page * pagination.pageSize, totalRows);

  return (
    <div
      data-slot="data-grid-pagination"
      className="flex flex-col items-center justify-between gap-2 px-4 py-2 sm:flex-row"
    >
      <span className="text-sm text-muted-foreground">
        {t('ui.table.showing', { from: formatNumber(start, locale), to: formatNumber(end, locale), total: formatNumber(totalRows, locale) })}
      </span>

      <div className="flex items-center gap-2">
        <select
          value={pagination.pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          className={cn(
            'h-8 rounded-sm border border-input bg-background px-2 text-sm',
            'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
          )}
          aria-label={t('ui.table.rowsPerPage')}
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          <Step to={1} off={pagination.page <= 1} label={t('ui.pagination.first')}><ChevronsLeft className="h-4 w-4" /></Step>
          <Step to={pagination.page - 1} off={pagination.page <= 1} label={t('ui.pagination.previous')}><ChevronLeft className="h-4 w-4" /></Step>

          <span className="px-2 text-sm tabular-nums">
            {pagination.page} / {pageCount}
          </span>

          <Step to={pagination.page + 1} off={pagination.page >= pageCount} label={t('ui.pagination.next')}><ChevronRight className="h-4 w-4" /></Step>
          <Step to={pageCount} off={pagination.page >= pageCount} label={t('ui.pagination.last')}><ChevronsRight className="h-4 w-4" /></Step>
        </div>
      </div>
    </div>
  );
}
DataGridPagination.displayName = 'DataGridPagination';

/** One step of the pager: a link where the host gives each page an address, else a button that says which page was asked for. */
function Step({ to, off, label, children }: { to: number; off: boolean; label: string; children: React.ReactNode }) {
  const { setPage, pageHref } = useDataGridContext();
  const className = cn(
    'inline-flex h-8 w-8 items-center justify-center rounded-sm border border-input bg-background text-sm',
    'hover:bg-accent hover:text-accent-foreground',
    'disabled:pointer-events-none disabled:opacity-50',
    'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
  );
  if (pageHref && !off) return <Link href={pageHref(to)} aria-label={label} className={className}>{children}</Link>;
  return <button type="button" onClick={() => setPage(to)} disabled={off} aria-label={label} className={className}>{children}</button>;
}
