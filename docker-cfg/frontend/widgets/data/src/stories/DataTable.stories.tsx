'use client';

import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Badge } from '@djangocfg/ui-core/components';
import { DataGrid } from '../DataGrid';
import { DataTable, type DataTableColumn, type DataTableSortState } from '../DataTable';

interface TeamMember {
  id: number;
  email: string;
  role: string;
}

const TEAM: TeamMember[] = [
  { id: 1, email: 'owner@example.com', role: 'owner' },
];

const TEAM_COLUMNS: DataTableColumn<TeamMember>[] = [
  { key: 'email', header: 'Email', sortable: true },
  {
    key: 'role',
    header: 'Role',
    sortable: true,
    cell: (row) => <Badge variant="secondary">{row.role}</Badge>,
  },
  { key: 'actions', header: 'Actions', align: 'right', cell: () => null },
];

const meta = {
  title: 'Widgets/Data/DataTable',
  component: DataTable,
  tags: ['autodocs'],
  args: {
    data: TEAM,
    columns: TEAM_COLUMNS,
    getRowId: (row) => row.id,
  },
  render: (args) => (
    <div className="mx-auto max-w-4xl p-6">
      <DataTable<TeamMember> {...args} />
    </div>
  ),
} satisfies Meta<typeof DataTable<TeamMember>>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Reproduces the "Team" panel from the cmdop Account page: few rows + footer pagination. */
export const TeamPanel: Story = {
  args: {
    pageSizeOptions: [25, 50, 100],
    initialPagination: { page: 1, pageSize: 25 },
  },
};

const USERS: TeamMember[] = Array.from({ length: 7 }, (_, i) => ({
  id: i + 1,
  email: `user${i + 1}@example.com`,
  role: i === 0 ? 'owner' : 'member',
}));

export const ManyRows: Story = {
  args: {
    data: USERS,
    selectionMode: 'multiple',
    pageSizeOptions: [5, 10, 25],
    initialPagination: { page: 1, pageSize: 5 },
  },
};

const ON_SERVER = 12_733;
const COLUMNS: DataTableColumn<TeamMember>[] = [
  { key: 'id', header: 'Number', sortable: true, align: 'right' },
  { key: 'email', header: 'Email' },
  { key: 'role', header: 'Role', cell: (row) => <button type="button">Call {row.id}</button> },
];

/** A server that sorts and cuts by itself, and takes a moment: what a hook of the generated client with `keepPreviousData` gives. */
function useServer(page: number, pageSize: number, sort: DataTableSortState) {
  const [answer, setAnswer] = useState<{ rows: TeamMember[]; loading: boolean }>({ rows: [], loading: true });
  useEffect(() => {
    setAnswer((before) => ({ ...before, loading: true }));
    const wait = setTimeout(() => {
      const first = (page - 1) * pageSize;
      const rows = Array.from({ length: Math.min(pageSize, ON_SERVER - first) }, (_, i) => {
        const id = sort.direction === 'desc' ? ON_SERVER - first - i : first + i + 1;
        return { id, email: `person${id}@example.com`, role: 'member' };
      });
      setAnswer({ rows, loading: false });
    }, 150);
    return () => clearTimeout(wait);
  }, [page, pageSize, sort]);
  return answer;
}

function PagesFromTheServer({ grid = false }: { grid?: boolean }) {
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10 });
  const [sort, setSort] = useState<DataTableSortState>({ key: null, direction: null });
  const [opened, setOpened] = useState<string[]>([]);
  const { rows, loading } = useServer(pagination.page, pagination.pageSize, sort);
  const Shown = grid ? DataGrid : DataTable;
  return (
    <div className="mx-auto max-w-3xl p-6">
      <Shown<TeamMember>
        data={rows} rowCount={ON_SERVER} columns={COLUMNS} getRowId={(row) => row.id} loading={loading}
        pagination={pagination} onPaginationChange={setPagination} pageSizeOptions={[10, 25]}
        sort={sort} onSortChange={(next) => { setSort(next); setPagination((now) => ({ ...now, page: 1 })); }}
        onRowClick={(row) => setOpened((all) => [...all, row.email])}
      />
      <p role="status" className="mt-3 text-sm text-muted-foreground">Opened: {opened.join(', ') || 'none'}</p>
    </div>
  );
}

const serverPages: Story['play'] = async ({ canvasElement }) => {
  const at = within(canvasElement);
  const slow = { timeout: 3000 };
  await at.findByText('person1@example.com', undefined, slow);
  await expect(at.getByText(/12,733/)).toBeVisible();

  // The second page is the server's ten rows, not the eleventh to twentieth of the ten that are here.
  await userEvent.click(at.getByRole('button', { name: 'Next' }));
  await expect(at.getByText('person1@example.com')).toBeInTheDocument(); // stays, dimmed, while the next one comes
  await at.findByText('person11@example.com', undefined, slow);
  await expect(at.getAllByRole('row')).toHaveLength(11);

  await userEvent.click(at.getByRole('button', { name: 'Last' }));
  await at.findByText('person12733@example.com', undefined, slow);
  await expect(at.getAllByRole('row')).toHaveLength(4);
  await expect(at.getByRole('button', { name: 'Next' })).toBeDisabled();

  // Sorting is asked of the server, by key, and said to a screen reader.
  const head = at.getByRole('columnheader', { name: 'Number' });
  within(head).getByRole('button').focus();
  await userEvent.keyboard('{Enter}{Enter}');
  await waitFor(() => expect(head).toHaveAttribute('aria-sort', 'descending'));
  await waitFor(() => expect(at.getAllByRole('row')[1]).toHaveTextContent('person12733@example.com'), slow);

  // A row opens by Enter; a button in it keeps its own.
  const row = at.getAllByRole('row')[2]!;
  row.focus();
  await userEvent.keyboard('{Enter}');
  await expect(at.getByRole('status')).toHaveTextContent('Opened: person12732@example.com');
  within(row).getByRole('button').focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(within(row).getByRole('button'));
  await expect(at.getByRole('status')).toHaveTextContent('Opened: person12732@example.com');
  await userEvent.click(within(row).getByText('person12732@example.com'));
  await expect(at.getByRole('status')).toHaveTextContent('Opened: person12732@example.com, person12732@example.com');
};

/** `rowCount`: the table shows one page of many thousands and does nothing to it by itself. */
export const ServerPages: Story = { render: () => <PagesFromTheServer />, play: serverPages };

/** `pageHref`: each page has an address, to open in a new tab or to send to somebody. */
export const PagesWithAnAddress: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      {[DataTable, DataGrid].map((Shown, i) => (
        <Shown<TeamMember> key={i} data={USERS.slice(0, 5)} rowCount={ON_SERVER} columns={TEAM_COLUMNS} getRowId={(row) => row.id}
          pagination={{ page: 2, pageSize: 5 }} pageHref={(page) => `?role=member&page=${page}`} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const at = within(canvasElement);
    for (const [name, page] of [['First', 1], ['Previous', 1], ['Next', 3], ['Last', 2547]] as const) {
      const links = at.getAllByRole('link', { name });
      await expect(links).toHaveLength(2);
      for (const link of links) await expect(link).toHaveAttribute('href', `?role=member&page=${page}`);
    }
  },
};

export const ServerPagesInTheGrid: Story = { render: () => <PagesFromTheServer grid />, play: serverPages };
