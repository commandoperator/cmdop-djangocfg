/**
 * Stepper, TagsInput and KeyValue, server side: the light safety pass (packages/@dev/completed/complex-components-safety,
 * step 2). Nobody consumes them yet, so this guards the basics only: they render on the server from minimal and from
 * bad input without throwing, and nest no button inside a button. Their keyboard paths are one `Safety` story each.
 */
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { nestedInteractive } from '../test-utils/nested-interactive';
import {
  KeyValue,
  KeyValueAdd,
  KeyValueItem,
  KeyValueKeyInput,
  KeyValueList,
  KeyValueRemove,
  KeyValueValueInput,
} from './layout/key-value';
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPrev,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from './navigation/stepper';
import { TagsInput, TagsInputInput, TagsInputItem, TagsInputItemDelete, TagsInputItemText } from './forms/tags-input';

function stepper(props: { value?: string; steps?: string[] }) {
  const steps = props.steps ?? ['one', 'two', 'three'];
  return (
    <Stepper value={props.value} onValueChange={() => {}}>
      <StepperList>
        {steps.map((step, i) => (
          <StepperItem key={`${step}-${i}`} value={step}>
            <StepperTrigger>
              <StepperIndicator />
              <StepperTitle>{step}</StepperTitle>
            </StepperTrigger>
            <StepperSeparator />
          </StepperItem>
        ))}
      </StepperList>
      {steps.map((step, i) => (
        <StepperContent key={`${step}-${i}`} value={step}>
          {step} content
        </StepperContent>
      ))}
      <StepperPrev>Back</StepperPrev>
      <StepperNext>Next</StepperNext>
    </Stepper>
  );
}

function tags(value: string[], extra: Partial<React.ComponentProps<typeof TagsInput>> = {}) {
  return (
    <TagsInput value={value} onChange={() => {}} {...extra}>
      {value.map((tag, i) => (
        <TagsInputItem key={`${tag}-${i}`} value={tag}>
          <TagsInputItemText />
          <TagsInputItemDelete />
        </TagsInputItem>
      ))}
      <TagsInputInput placeholder="Add a tag" />
    </TagsInput>
  );
}

function keyValue(value: { id: string; key: string; value: string }[], extra: Partial<React.ComponentProps<typeof KeyValue>> = {}) {
  return (
    <KeyValue value={value} onValueChange={() => {}} {...extra}>
      <KeyValueList>
        <KeyValueItem>
          <KeyValueKeyInput placeholder="Key" />
          <KeyValueValueInput placeholder="Value" />
          <KeyValueRemove />
        </KeyValueItem>
      </KeyValueList>
      <KeyValueAdd />
    </KeyValue>
  );
}

const CASES: Record<string, { minimal: React.ReactElement; bad: React.ReactElement[] }> = {
  Stepper: {
    minimal: stepper({}),
    bad: [stepper({ steps: [] }), stepper({ value: 'missing' }), stepper({ steps: ['dup', 'dup', ''] })],
  },
  TagsInput: {
    minimal: tags([]),
    bad: [
      tags(['dup', 'dup', '', 'x'.repeat(500), '<script>alert(1)</script>']),
      tags(['a', 'b', 'c'], { max: 1 }),
      tags(['a'], { disabled: true }),
    ],
  },
  KeyValue: {
    minimal: keyValue([]),
    bad: [
      keyValue([{ id: '1', key: 'dup', value: '' }, { id: '2', key: 'dup', value: '<script>alert(1)</script>' }]),
      keyValue([{ id: '1', key: '', value: '' }], { maxItems: 0, minItems: 5 }),
      keyValue([{ id: 'same', key: 'a', value: '1' }, { id: 'same', key: 'b', value: '2' }], { disabled: true }),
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
