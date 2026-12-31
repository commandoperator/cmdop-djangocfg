# DataTable

Lighter sibling of `DataGrid`. Same sort / filter / pagination / selection model, but no column resizing, no sticky header, no `width`/`minWidth`/`maxWidth` per column — use when you want a plain semantic `<table>` for read-heavy lists. For resizable / sticky-header grids reach for `DataGrid` instead.

```tsx
import { DataTable } from '@djangocfg/widget-data/data-table';

<DataTable
  data={invoices}
  columns={[
    { key: 'number', header: '#',      sortable: true },
    { key: 'client', header: 'Client', filterable: true },
    { key: 'total',  header: 'Total',  align: 'right' },
  ]}
  getRowId={(inv) => inv.id}
  onRowClick={openInvoice}
/>
```

## Pages from the server

Without `rowCount` the table sorts, filters and cuts `data` itself, so it needs all of it. With `rowCount` it does nothing to `data` and only says what was asked for:

```tsx
const [page, setPage] = useQueryState('page', parseAsInteger.withDefault(1));
const [sort, setSort] = useState<DataTableSortState>({ key: null, direction: null });
const { data, isPlaceholderData, isPending } = usePeople(
  { page, page_size: 25, ordering: sort.key ? `${sort.direction === 'desc' ? '-' : ''}${sort.key}` : undefined },
  { query: { placeholderData: keepPreviousData } },
);

<DataTable
  data={data?.results ?? []} rowCount={data?.count ?? 0} loading={isPending || isPlaceholderData}
  pagination={{ page, pageSize: 25 }} onPaginationChange={(next) => setPage(next.page)} pageSizeOptions={[25]}
  sort={sort} onSortChange={(next) => { setSort(next); setPage(1); }}
  columns={columns} getRowId={(row) => row.id} onRowClick={open}
/>
```

While the next page loads, the rows of the last one stay, dimmed. Going back to page 1 when the sort or a filter changes is yours, as above. With `pageHref={(n) => `?${new URLSearchParams({ ...filters, page: String(n) })}`}` every page has an address that opens in a new tab and can be sent to somebody.
A row with `onRowClick` is reached by Tab and opened by Enter; a button or
link in a cell does only its own.

## Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `data` | `T[]` | — | Row data. |
| `rowCount` | `number` | — | Rows on the server. With it `data` is one page that the server has sorted, filtered and cut; see below. |
| `pageHref` | `(page) => string` | — | The address of a page: the pager draws links instead of buttons. |
| `columns` | `DataTableColumn<T>[]` | — | Column defs (`key`, `header`, `cell?`, `sortable?`, `filterable?`, `align?`, `filterFn?`). |
| `getRowId` | `(row: T) => string \| number` | — | Stable row id. |
| `selectionMode` | `'none' \| 'single' \| 'multiple'` | `'none'` | Selection behaviour. |
| `initialSelectedIds` / `onSelectionChange` | `RowId[]` / `(ids) => void` | — | Uncontrolled selection. |
| `sort` / `onSortChange` / `initialSort` | `DataTableSortState` | — | Controlled or uncontrolled sort. |
| `filters` / `onFilterChange` / `initialFilters` | `DataTableFilterState` | — | Per-column text filters. |
| `pagination` / `onPaginationChange` / `initialPagination` | `DataTablePaginationState` | — | Controlled or uncontrolled pagination. |
| `pageSizeOptions` | `number[]` | `[10, 25, 50, 100]` | Page-size choices. |
| `loading` | `boolean` | `false` | Loading state. |
| `emptyMessage` | `ReactNode` | — | Rendered when `data` is empty. |
| `getRowClassName` | `(row, i) => string` | — | Per-row class hook. |
| `onRowClick` / `onRowDoubleClick` | `(row) => void` | — | Row event handlers. |

Composable parts (`DataTableProvider`, `DataTableHeader`, `DataTableRow`, `DataTablePagination`) are exported for custom compositions.

---

Adapted from jalcoui (MIT).
