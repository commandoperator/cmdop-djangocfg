/* eslint-disable react/jsx-key -- the cases are a table of elements, never rendered as a list */
/**
 * The pickers' safety contract, server side (packages/@dev/planned/complex-components-safety, step 1).
 *
 * Every picker renders on the server from its required props, from bad input (empty, unknown, duplicate values,
 * odd strings) and disabled, without throwing, and its closed field never nests a button inside a button. The
 * interaction half (keyboard, picking, chips, a parent re-rendering with new literals) is
 * `SelectSafety.stories.tsx`.
 */
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Combobox } from './combobox';
import { ComboboxAsync } from './combobox-async';
import { CountrySelect } from './country-select';
import { LanguageSelect } from './language-select';
import { MultiSelect } from './multi-select';
import { MultiSelectPro } from './multi-select-pro';
import { MultiSelectProAsync } from './multi-select-pro-async';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

const FRUIT = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'durian', label: 'Durian', disabled: true },
];
const ODD = [
  { value: 'dup', label: 'Duplicate' },
  { value: 'dup', label: 'Duplicate again' },
  { value: '', label: '' },
  { value: 'x'.repeat(500), label: '<script>alert(1)</script>' },
];
const noop = () => {};

/** Interactive elements inside another interactive element, by tag nesting in the server HTML. */
function nestedInteractive(html: string): string[] {
  const stack: string[] = [];
  const found: string[] = [];
  for (const match of html.matchAll(/<(\/?)(button|a)\b[^>]*?(\/?)>/g)) {
    const [, closing, tag, selfClosing] = match;
    if (selfClosing) continue;
    if (closing) stack.pop();
    else {
      if (stack.length > 0) found.push(`${stack.join('>')}>${tag}`);
      stack.push(tag!);
    }
  }
  return found;
}

function selectField(props: { value?: string; disabled?: boolean; items?: typeof FRUIT }) {
  return (
    <Select value={props.value} disabled={props.disabled}>
      <SelectTrigger>
        <SelectValue placeholder="Pick" />
      </SelectTrigger>
      <SelectContent>
        {(props.items ?? FRUIT).map((o, i) => (
          <SelectItem key={`${o.value}-${i}`} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Each picker, in the cases the contract names. `bad` gets values the options do not hold. */
const PICKERS: Record<string, { minimal: React.ReactElement; bad: React.ReactElement[]; disabled: React.ReactElement; selected: React.ReactElement }> = {
  Select: {
    minimal: selectField({}),
    bad: [selectField({ items: [] }), selectField({ value: 'missing' }), selectField({ items: ODD.filter((o) => o.value) })],
    disabled: selectField({ disabled: true }),
    selected: selectField({ value: 'apple' }),
  },
  Combobox: {
    minimal: <Combobox options={FRUIT} />,
    bad: [<Combobox options={[]} />, <Combobox options={FRUIT} value="missing" />, <Combobox options={ODD} value="dup" />],
    disabled: <Combobox options={FRUIT} disabled />,
    selected: <Combobox options={FRUIT} value="apple" />,
  },
  ComboboxAsync: {
    minimal: <ComboboxAsync options={FRUIT} value={null} onValueChange={noop} searchValue="" onSearchChange={noop} />,
    bad: [
      <ComboboxAsync options={[]} value="missing" onValueChange={noop} searchValue="zzz" onSearchChange={noop} />,
      <ComboboxAsync options={ODD} value="dup" onValueChange={noop} searchValue={'<b>'} onSearchChange={noop} clearable />,
    ],
    disabled: <ComboboxAsync options={FRUIT} value="apple" onValueChange={noop} searchValue="" onSearchChange={noop} disabled clearable />,
    selected: <ComboboxAsync options={FRUIT} value="apple" onValueChange={noop} searchValue="" onSearchChange={noop} clearable />,
  },
  MultiSelect: {
    minimal: <MultiSelect options={FRUIT} />,
    bad: [<MultiSelect options={[]} value={['missing']} />, <MultiSelect options={ODD} value={['dup', 'dup', '']} />],
    disabled: <MultiSelect options={FRUIT} value={['apple']} disabled />,
    selected: <MultiSelect options={FRUIT} value={['apple', 'banana']} />,
  },
  MultiSelectPro: {
    minimal: <MultiSelectPro options={FRUIT} />,
    bad: [<MultiSelectPro options={[]} defaultValue={['missing']} />, <MultiSelectPro options={ODD} defaultValue={['dup', 'dup', '']} />],
    disabled: <MultiSelectPro options={FRUIT} defaultValue={['apple']} disabled />,
    selected: <MultiSelectPro options={FRUIT} defaultValue={['apple', 'banana']} maxCount={1} />,
  },
  MultiSelectProAsync: {
    minimal: <MultiSelectProAsync options={FRUIT} searchValue="" onSearchChange={noop} />,
    bad: [
      <MultiSelectProAsync options={[]} defaultValue={['missing']} searchValue="zzz" onSearchChange={noop} />,
      <MultiSelectProAsync options={ODD} defaultValue={['dup', 'dup', '']} searchValue="" onSearchChange={noop} />,
    ],
    disabled: <MultiSelectProAsync options={FRUIT} defaultValue={['apple']} searchValue="" onSearchChange={noop} disabled />,
    selected: <MultiSelectProAsync options={FRUIT} defaultValue={['apple', 'banana']} searchValue="" onSearchChange={noop} />,
  },
  CountrySelect: {
    minimal: <CountrySelect />,
    bad: [<CountrySelect value={['XX', '', 'us']} />, <CountrySelect value={['US', 'US']} multiple={false} />],
    disabled: <CountrySelect value={['US']} disabled />,
    selected: <CountrySelect value={['US', 'DE']} />,
  },
  LanguageSelect: {
    minimal: <LanguageSelect />,
    bad: [<LanguageSelect value={['xx', '', 'EN']} />, <LanguageSelect value={['en', 'en']} multiple={false} />],
    disabled: <LanguageSelect value={['en']} disabled />,
    selected: <LanguageSelect value={['en', 'de']} />,
  },
};

describe.each(Object.entries(PICKERS))('%s', (_name, cases) => {
  it('renders on the server from its required props only', () => {
    expect(renderToString(cases.minimal)).toContain('<');
  });

  it('renders bad input without throwing', () => {
    for (const element of cases.bad) expect(() => renderToString(element)).not.toThrow();
  });

  it('renders disabled', () => {
    expect(() => renderToString(cases.disabled)).not.toThrow();
  });

  it('nests no button inside a button, empty or with a selection', () => {
    for (const element of [cases.minimal, cases.selected, cases.disabled, ...cases.bad]) {
      expect(nestedInteractive(renderToString(element))).toEqual([]);
    }
  });

  it('does not inject markup from a label', () => {
    for (const element of cases.bad) expect(renderToString(element)).not.toContain('<script>');
  });
});

describe('nestedInteractive', () => {
  it('finds a button in a button and passes siblings', () => {
    expect(nestedInteractive('<button><span><button>x</button></span></button>')).toEqual(['button>button']);
    expect(nestedInteractive('<div role="combobox"><button>x</button></div><button>y</button>')).toEqual([]);
  });
});
