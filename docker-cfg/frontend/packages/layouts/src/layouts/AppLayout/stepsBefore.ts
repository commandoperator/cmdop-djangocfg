import { readTrail } from '@djangocfg/analytics';

/** The last pages and presses, as an error report shows them: `12 s before: press button "Send"`. */
export function stepsBefore(): string[] {
  return readTrail().map(({ ago, did, what }) => `${ago < 1000 ? '<1' : Math.round(ago / 1000)} s before: ${did} ${what}`);
}
