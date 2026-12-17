/**
 * The forms batch, server side (packages/@dev/completed/complex-components-safety, step 3): Editable, SegmentedInput,
 * TimePicker, PhoneInput and SettingRow render on the server from minimal, bad and disabled input without throwing,
 * nest no button inside a button and inject no markup from a value. Their keyboard paths are the `Safety` stories.
 */
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { nestedInteractive } from '../../test-utils/nested-interactive';
import { Button } from '../forms/button';
import { Editable, EditableInput, EditablePreview } from './editable';
import { PhoneInput } from './phone-input';
import { SegmentedInput } from './segmented-input';
import { SettingRow, SettingsBlock } from './setting-row';
import { TimePicker } from './time-picker';

const SCRIPT = '<script>alert(1)</script>';

function editable(props: React.ComponentProps<typeof Editable> = {}) {
  return (
    <Editable {...props}>
      <EditablePreview />
      <EditableInput />
    </Editable>
  );
}

const CASES: Record<string, { minimal: React.ReactElement; bad: React.ReactElement[] }> = {
  Editable: {
    minimal: editable(),
    bad: [
      editable({ value: SCRIPT }),
      editable({ value: '', placeholder: SCRIPT }),
      editable({ defaultValue: 'x'.repeat(5000), disabled: true }),
    ],
  },
  SegmentedInput: {
    minimal: <SegmentedInput aria-label="Code" />,
    bad: [
      <SegmentedInput key="0" aria-label="Code" length={0} />,
      <SegmentedInput key="1" aria-label="Code" length={4} value="123456789" />,
      <SegmentedInput key="2" aria-label="Code" value={SCRIPT} disabled />,
    ],
  },
  TimePicker: {
    minimal: <TimePicker />,
    bad: [
      <TimePicker key="0" value="25:99" />,
      <TimePicker key="1" value="not a time" min="23:00" max="01:00" />,
      <TimePicker key="2" value={SCRIPT} disabled />,
    ],
  },
  PhoneInput: {
    minimal: <PhoneInput />,
    bad: [
      <PhoneInput key="0" value="12" />,
      <PhoneInput key="1" value={'+' + '9'.repeat(40)} />,
      <PhoneInput key="2" value={SCRIPT} disabled />,
    ],
  },
  SettingRow: {
    minimal: <SettingRow label="Name" />,
    bad: [
      <SettingRow key="0" label={SCRIPT} value={SCRIPT} description={SCRIPT} />,
      <SettingRow key="1" label="Phone" type="phone" value="garbage" editable onSave={() => {}} />,
      <SettingRow key="2" label="Name" value="" placeholder={SCRIPT} editable onSave={() => {}} disabled />,
      <SettingsBlock key="3" title="Block" collapsible>
        <SettingRow label="Dark" toggle checked />
      </SettingsBlock>,
    ],
  },
};

describe.each(Object.entries(CASES))('%s', (_name, cases) => {
  it('renders on the server from minimal props', () => {
    expect(renderToString(cases.minimal)).toContain('<');
  });

  it('renders bad input without throwing', () => {
    for (const element of cases.bad) expect(() => renderToString(element)).not.toThrow();
  });

  it('nests no button inside a button', () => {
    for (const element of [cases.minimal, ...cases.bad]) expect(nestedInteractive(renderToString(element))).toEqual([]);
  });

  it('does not inject markup from a value', () => {
    for (const element of cases.bad) expect(renderToString(element)).not.toContain('<script>');
  });
});

describe('SettingRow clickable rows', () => {
  // A row with `onClick` is a button; a control inside it would be a button in a button (invalid HTML, a hydration
  // error, a screen-reader trap), and a click on the control would also fire the row.
  it.each([
    ['toggle', <SettingRow key="t" label="Dark" toggle checked onClick={() => {}} />],
    ['action', <SettingRow key="a" label="Sign out" action={<Button>Out</Button>} onClick={() => {}} />],
    ['editable', <SettingRow key="e" label="Phone" type="phone" value="+1" editable onSave={() => {}} onClick={() => {}} />],
    ['navigation with a control', <SettingRow key="n" label="Plan" navigation toggle onClick={() => {}} />],
  ])('%s: no nested interactive element', (_name, element) => {
    expect(nestedInteractive(renderToString(element))).toEqual([]);
  });
});

describe('SettingRow names its control', () => {
  it('the switch is named by the row label', () => {
    const html = renderToString(<SettingRow label="Dark mode" toggle checked={false} />);
    const labelId = /<div id="([^"]+)"[^>]*>Dark mode<\/div>/.exec(html)?.[1];
    expect(labelId).toBeTruthy();
    expect(html).toMatch(new RegExp(`role="switch"[^>]*aria-labelledby="${labelId}"|aria-labelledby="${labelId}"[^>]*role="switch"`));
  });
});
