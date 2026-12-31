'use client';

import * as React from 'react';
import { useAppT, useI18n } from '@djangocfg/i18n';
import { formatNumber } from '@djangocfg/ui-core/lib';
import {
  Button,
  ButtonLink,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@djangocfg/ui-core/components';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

import { useDataTableContext } from '../context/DataTableContext';

export function DataTablePagination() {
  const { pagination, setPage, setPageSize, totalRows, pageCount, pageSizeOptions } =
    useDataTableContext();
  const t = useAppT();
  const { locale } = useI18n();

  const start = totalRows === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const end = Math.min(pagination.page * pagination.pageSize, totalRows);

  return (
    <div
      data-slot="data-table-pagination"
      className="flex flex-col items-center justify-between gap-2 border-t border-border px-4 py-2 sm:flex-row"
    >
      <span className="text-sm text-muted-foreground">
        {t('ui.table.showing', { from: formatNumber(start, locale), to: formatNumber(end, locale), total: formatNumber(totalRows, locale) })}
      </span>

      <div className="flex items-center gap-2">
        <Select
          value={String(pagination.pageSize)}
          onValueChange={(value) => setPageSize(Number(value))}
        >
          {/* `--radius` is the shared control corner used by ui-core <Button>,
            * so the page-size trigger and the nav buttons round identically. */}
          <SelectTrigger
            className="h-8 w-auto gap-1 rounded-[var(--radius)] px-2 shadow-none"
            aria-label={t('ui.table.rowsPerPage')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizeOptions.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Nav controls reuse the library <Button> (outline/icon) rather than a
          * bespoke button, so hover, disabled, focus-ring and radius all track
          * the rest of the app automatically. `h-8 w-8` shrinks the default
          * icon size (h-9 w-9) to match the compact pagination row.
          * `elevated={false}` drops the variant's shadow so the buttons sit
          * flat against the panel, matching the shadow-less page-size select. */}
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
DataTablePagination.displayName = 'DataTablePagination';

/** One step of the pager: a link where the host gives each page an address, else a button that says which page was asked for. */
function Step({ to, off, label, children }: { to: number; off: boolean; label: string; children: React.ReactNode }) {
  const { setPage, pageHref } = useDataTableContext();
  const look = { variant: 'outline', size: 'icon', elevated: false, className: 'h-8 w-8', 'aria-label': label } as const;
  if (pageHref && !off) return <ButtonLink {...look} href={pageHref(to)}>{children}</ButtonLink>;
  return <Button {...look} onClick={() => setPage(to)} disabled={off}>{children}</Button>;
}
