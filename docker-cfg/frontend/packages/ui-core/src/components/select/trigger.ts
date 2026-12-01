import { cn } from '../../lib/utils';
import { CONTROL_SIZE, type FieldControlSize } from '../forms/control-size';

/**
 * The shared class list for a select-like trigger.
 *
 * Every picker in this folder renders its closed state as a `Button` — that is
 * what gives it the focus ring, the border and the disabled handling for free.
 * But a button is an ACTION, and `Button` styles it accordingly with
 * `font-semibold`; a picker's closed state is a FIELD showing a value, and a
 * value has no business being heavier than the label above it. Left alone the
 * trigger rendered "Volkswagen" bolder than its own "Make" label, and the
 * placeholder came out bold too.
 *
 * `font-normal` restores the weight `Input` uses — the control it actually
 * belongs next to in a form. It sits here rather than in seven component files
 * so the next picker inherits the decision instead of re-deciding it.
 */
/* `bg-input`: the surface `Input` uses, so a picker beside a field is the same colour (it was the outline button's
   `bg-background`, a different grey on a card; CarAPIS onboarding 2026-12-01). */
export const SELECT_TRIGGER_CLASS = "w-full justify-between font-normal bg-input";

/**
 * The same, for pickers whose trigger grows with its content (chips, tags,
 * multiple rows) instead of keeping a fixed control height.
 */
export const SELECT_TRIGGER_MULTI_CLASS = cn(
  "w-full justify-between font-normal bg-input h-auto py-2",
  CONTROL_SIZE.default.minHeight,
);

/**
 * The trigger class at a ladder size. A picker's trigger is a `Button`, so the
 * `Button` `size` sets the height; this adds the FIELD padding and type size of
 * that rung, so a picker set to `lg` lines up with `<Input inputSize="lg">` in
 * the same form (CarAPIS onboarding, 2026-12-01: the country picker stood a rung
 * shorter than the inputs beside it). No size keeps the old look unchanged.
 */
export const selectTriggerClass = (size?: FieldControlSize, multiple = false): string =>
  size === undefined
    ? (multiple ? SELECT_TRIGGER_MULTI_CLASS : SELECT_TRIGGER_CLASS)
    : multiple
      ? cn(SELECT_TRIGGER_MULTI_CLASS, CONTROL_SIZE[size].minHeight, CONTROL_SIZE[size].field, "py-2")
      : cn(SELECT_TRIGGER_CLASS, CONTROL_SIZE[size].field);
