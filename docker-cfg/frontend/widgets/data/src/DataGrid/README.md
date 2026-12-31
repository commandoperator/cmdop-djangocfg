# DataGrid

Headless data grid with built-in sort / filter / pagination / selection and column resizing. Composable: `<DataGrid>` is the all-in-one entry point, while `DataGridProvider` + `DataGridHeader` / `DataGridRow` / `DataGridCell` / `DataGridPagination` let you swap individual parts. Pure React, no `@tanstack/react-table` dependency.

```tsx
import { DataGrid } from '@djangocfg/widget-data/data-grid';

<DataGrid
  data={users}
  columns={[
    { key: 'name',  header: 'Name',  sortable: true, filterable: true },
    { key: 'email', header: 'Email', sortable: true },
    { key: 'role',  header: 'Role',  align: 'right' },
  ]}
  getRowId={(u) => u.id}
  selectionMode="multiple"
  onSelectionChange={setSelected}
/>
```

## Pages from the server

Without `rowCount` the table sorts, filters and cuts `data` itself, so it needs all of it. With `rowCount` it does nothing to `data` and only says what was asked for:

```tsx
const [page, setPage] = useQueryState('page', parseAsInteger.withDefault(1));
const [sort, setSort] = useState<DataGridSortState>({ key: null, direction: null });
const { data, isPlaceholderData, isPending } = usePeople(
  { page, page_size: 25, ordering: sort.key ? `${sort.direction === 'desc' ? '-' : ''}${sort.key}` : undefined },
  { query: { placeholderData: keepPreviousData } },
);

<DataGrid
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
| `columns` | `DataGridColumn<T>[]` | — | Column defs (`key`, `header`, `cell?`, `sortable?`, `filterable?`, `width?`, `align?`, `filterFn?`). |
| `getRowId` | `(row: T) => string \| number` | — | Stable row id. |
| `selectionMode` | `'none' \| 'single' \| 'multiple'` | `'none'` | Selection behaviour. |
| `initialSelectedIds` / `onSelectionChange` | `RowId[]` / `(ids) => void` | — | Uncontrolled selection. |
| `sort` / `onSortChange` / `initialSort` | `DataGridSortState` | — | Controlled or uncontrolled sort. |
| `filters` / `onFilterChange` / `initialFilters` | `DataGridFilterState` | — | Per-column text filters. |
| `pagination` / `onPaginationChange` / `initialPagination` | `DataGridPaginationState` | — | Controlled or uncontrolled pagination. |
| `pageSizeOptions` | `number[]` | `[10, 25, 50, 100]` | Page-size choices. |
| `resizable` | `boolean` | `false` | Enable column resizing. |
| `stickyHeader` | `boolean` | `true` | Sticky header row. |
| `loading` | `boolean` | `false` | Loading state. |
| `emptyMessage` | `ReactNode` | — | Rendered when `data` is empty. |
| `getRowClassName` | `(row, i) => string` | — | Per-row class hook. |
| `onRowClick` / `onRowDoubleClick` | `(row) => void` | — | Row event handlers. |

## Notes

- No virtualization — for >10k rows pair with pagination or use a virtualized list above the grid.
- All state slots support both controlled (`sort` + `onSortChange`) and uncontrolled (`initialSort`) usage.

---

Adapted from jalcoui (MIT).
