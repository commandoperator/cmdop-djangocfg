import { useEffect, useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Combobox } from './combobox';
import { ComboboxAsync } from './combobox-async';
import { CountrySelect } from './country-select';
import { LanguageSelect } from './language-select';
import { MultiSelect } from './multi-select';
import { MultiSelectPro } from './multi-select-pro';
import { MultiSelectProAsync } from './multi-select-pro-async';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

/**
 * The pickers' safety contract, in the browser (packages/@dev/completed/complex-components-safety, step 1).
 *
 * Each story is the way a consumer actually writes it: options and defaults as literals in the parent's render,
 * rebuilt on every parent render. The play opens the picker by keyboard, picks, removes a chip where there are
 * chips, and makes the parent re-render: what the user chose must survive, and nothing may loop (the global
 * render-loop guard fails a story that does). The server half is `select-safety.test.tsx`.
 */
const meta = {
  title: 'Packages/UI Core/Select/Safety',
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const FRUIT = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry' },
  { value: 'durian', label: 'Durian', disabled: true },
];

/**
 * A copy that is new whenever `tick` changes. A literal in the story would not do: the React Compiler memoizes it,
 * and consumers' code is not always compiled.
 */
function fresh<T extends object>(items: T[], tick: number): T[] {
  return items.map((item) => ({ ...item, _tick: tick }) as T);
}

/** The parent: a button that re-renders it, and its render count for the play to read. */
function Parent({ children }: { children: (tick: number) => ReactNode }) {
  const [tick, setTick] = useState(0);
  return (
    <div className="flex max-w-md flex-col gap-3">
      <button type="button" className="self-start rounded border px-2 py-1 text-sm" onClick={() => setTick((t) => t + 1)}>
        Re-render parent
      </button>
      <span data-testid="tick">{tick}</span>
      {children(tick)}
    </div>
  );
}

const body = () => within(document.body);

async function rerenderParent(canvasElement: HTMLElement, times = 3) {
  const canvas = within(canvasElement);
  const before = Number(canvas.getByTestId('tick').textContent);
  for (let i = 0; i < times; i++) await userEvent.click(canvas.getByRole('button', { name: 'Re-render parent' }));
  await waitFor(() => expect(canvas.getByTestId('tick')).toHaveTextContent(String(before + times)));
}

/** Focus the closed field by keyboard, open it with Enter, and wait for the search box to take focus. */
async function openByKeyboard(field: HTMLElement) {
  field.focus();
  await expect(field).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(field).toHaveAttribute('aria-expanded', 'true'));
  // The popover moves focus to its search box a frame after opening; keys typed before that go to the field.
  await waitFor(() => expect(document.activeElement?.hasAttribute('cmdk-input')).toBe(true));
}

/** Type into the open picker's search box and take the first match with Enter. */
async function pickBySearch(text: string) {
  await userEvent.keyboard(text);
  await userEvent.keyboard('{Enter}');
}

async function closeWithEscape(field: HTMLElement) {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(field).toHaveAttribute('aria-expanded', 'false'));
  // The popover animates out and only then hands focus back to the field; reopening before that loses the focus.
  await waitFor(() => expect(document.querySelector('[cmdk-input]')).toBeNull());
  await waitFor(() => expect(field).toHaveFocus());
}

export const SelectKeepsChoice: Story = {
  render: () => {
    function Host() {
      const [value, setValue] = useState('');
      return (
        <Parent>
          {(tick) => (
            <Select value={value} onValueChange={setValue}>
              <SelectTrigger aria-label="Fruit">
                <SelectValue placeholder="Pick a fruit" />
              </SelectTrigger>
              <SelectContent>
                {fresh(FRUIT, tick).map((o) => (
                  <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Parent>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('combobox', { name: 'Fruit' });
    field.focus();
    await userEvent.keyboard('{Enter}');
    await body().findByRole('option', { name: 'Cherry' });
    // Radix Select: typeahead moves to the row, Enter takes it.
    await userEvent.keyboard('Ch');
    await waitFor(() => expect(body().getByRole('option', { name: 'Cherry' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(field).toHaveTextContent('Cherry'));
    // Radix hides the rest of the page while the list is open; wait until it has let go.
    await waitFor(() => expect(body().queryByRole('listbox')).toBeNull());
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: 'Re-render parent' })).toBeVisible());
    await rerenderParent(canvasElement);
    await expect(field).toHaveTextContent('Cherry');
    await expect(field).toHaveAttribute('aria-expanded', 'false');
  },
};

export const ComboboxKeepsChoice: Story = {
  render: () => (
    <Parent>{(tick) => <Combobox aria-label="Fruit" options={fresh(FRUIT, tick)} placeholder="Pick a fruit" />}</Parent>
  ),
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('combobox', { name: 'Fruit' });
    await openByKeyboard(field);
    await pickBySearch('ban');
    await waitFor(() => expect(field).toHaveTextContent('Banana'));
    await rerenderParent(canvasElement);
    await expect(field).toHaveTextContent('Banana');
  },
};

export const ComboboxAsyncKeepsChoice: Story = {
  render: () => {
    function Host() {
      const [value, setValue] = useState<string | null>(null);
      const [search, setSearch] = useState('');
      // A server: the list for a query arrives 300 ms after it, so the rows change after the typing has stopped.
      const [answered, setAnswered] = useState('');
      useEffect(() => {
        const timer = setTimeout(() => setAnswered(search), 300);
        return () => clearTimeout(timer);
      }, [search]);
      return (
        <Parent>
          {(tick) => (
            <ComboboxAsync
              aria-label="Fruit"
              options={fresh(FRUIT, tick).filter((o) => o.label.toLowerCase().includes(answered.toLowerCase()))}
              value={value}
              onValueChange={setValue}
              searchValue={search}
              onSearchChange={setSearch}
              placeholder="Pick a fruit"
              clearable
            />
          )}
        </Parent>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('combobox', { name: 'Fruit' });
    await openByKeyboard(field);
    await userEvent.keyboard('che');
    // Wait for the server's rows, then Enter: the highlight must be on the row that arrived, not on a stale one.
    await waitFor(() => expect(body().queryByRole('option', { name: 'Apple' })).toBeNull());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(field).toHaveTextContent('Cherry'));
    await rerenderParent(canvasElement);
    await expect(field).toHaveTextContent('Cherry');
  },
};

export const MultiSelectKeepsChipsAndRemovesOne: Story = {
  render: () => (
    <Parent>{(tick) => <MultiSelect aria-label="Fruits" options={fresh(FRUIT, tick)} placeholder="Pick fruit" />}</Parent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'Fruits' });
    await openByKeyboard(field);
    await pickBySearch('app');
    await closeWithEscape(field);
    await openByKeyboard(field);
    await pickBySearch('ban');
    await closeWithEscape(field);
    await expect(canvas.getByRole('button', { name: 'Remove Apple' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
    await rerenderParent(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Apple' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Remove Apple' })).not.toBeInTheDocument());
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
    await expect(field).toHaveAttribute('aria-expanded', 'false'); // removing a chip does not open the list
  },
};

/**
 * The 2026-12-16 fault: `defaultValue` as a literal in the parent. The user's choice must survive the parent's
 * re-render; resetting it to the default (or looping) is the bug.
 */
export const MultiSelectProKeepsChoiceOverLiteralDefault: Story = {
  render: () => (
    <Parent>
      {(tick) => (
        <MultiSelectPro aria-label="Fruits" options={fresh(FRUIT, tick)} defaultValue={fresh([{ v: 'apple' }], tick).map((o) => o.v)} placeholder="Pick fruit" />
      )}
    </Parent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Remove Apple' })).toBeInTheDocument();
    const field = canvas.getByRole('combobox', { name: 'Fruits' });
    await openByKeyboard(field);
    await pickBySearch('che');
    await closeWithEscape(field);
    await expect(canvas.getByRole('button', { name: 'Remove Cherry' })).toBeInTheDocument();
    await rerenderParent(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Remove Cherry' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Remove Apple' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Apple' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Remove Apple' })).not.toBeInTheDocument());
  },
};

export const MultiSelectProAsyncKeepsChoiceOverLiteralDefault: Story = {
  render: () => {
    function Host() {
      const [search, setSearch] = useState('');
      return (
        <Parent>
          {(tick) => (
            <MultiSelectProAsync
              aria-label="Fruits"
              options={fresh(FRUIT, tick).filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))}
              defaultValue={fresh([{ v: 'banana' }], tick).map((o) => o.v)}
              searchValue={search}
              onSearchChange={setSearch}
              placeholder="Pick fruit"
            />
          )}
        </Parent>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
    const field = canvas.getByRole('combobox', { name: 'Fruits' });
    await openByKeyboard(field);
    await userEvent.keyboard('app');
    // While searching there is no "Select all": cmdk would highlight it, and Enter would take it instead of the match.
    await waitFor(() => expect(body().queryByRole('option', { name: 'Select all' })).toBeNull());
    await userEvent.keyboard('{Enter}');
    await closeWithEscape(field);
    await rerenderParent(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Remove Apple' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
  },
};

export const CountrySelectKeepsChoice: Story = {
  render: () => {
    function Host() {
      const [value, setValue] = useState<string[]>([]);
      return <Parent>{() => <CountrySelect aria-label="Countries" multiple value={value} onChange={setValue} />}</Parent>;
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'Countries' });
    await openByKeyboard(field);
    await pickBySearch('Germany');
    await closeWithEscape(field);
    await expect(canvas.getByRole('button', { name: 'Remove Germany' })).toBeInTheDocument();
    await rerenderParent(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Germany' }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Remove Germany' })).not.toBeInTheDocument());
  },
};

export const LanguageSelectKeepsChoice: Story = {
  render: () => {
    function Host() {
      const [value, setValue] = useState<string[]>([]);
      return <Parent>{() => <LanguageSelect aria-label="Languages" multiple value={value} onChange={setValue} />}</Parent>;
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'Languages' });
    await openByKeyboard(field);
    await pickBySearch('French');
    await closeWithEscape(field);
    const chip = await canvas.findByRole('button', { name: /^Remove French/ });
    await rerenderParent(canvasElement);
    await userEvent.click(chip.isConnected ? chip : canvas.getByRole('button', { name: /^Remove French/ }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Remove French/ })).not.toBeInTheDocument());
  },
};

/**
 * "Select all" over a list that holds only part of the options (a server page) adds that page to the selection; a
 * choice made on an earlier page stays.
 */
export const SelectAllAddsToTheSelection: Story = {
  render: () => {
    function Host() {
      const [page, setPage] = useState(1);
      return (
        <div className="flex max-w-md flex-col gap-3">
          <button type="button" className="self-start rounded border px-2 py-1 text-sm" onClick={() => setPage(2)}>
            Next page
          </button>
          <MultiSelectProAsync
            aria-label="Fruits"
            options={page === 1 ? FRUIT.slice(0, 2) : FRUIT.slice(2, 3)}
            defaultValue={['banana']}
            searchValue=""
            onSearchChange={() => {}}
          />
        </div>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }));
    const field = canvas.getByRole('combobox', { name: 'Fruits' });
    await openByKeyboard(field);
    await userEvent.click(await body().findByRole('option', { name: 'Select all' }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Remove Cherry' })).toBeInTheDocument());
    await expect(canvas.getByRole('button', { name: 'Remove Banana' })).toBeInTheDocument();
  },
};
