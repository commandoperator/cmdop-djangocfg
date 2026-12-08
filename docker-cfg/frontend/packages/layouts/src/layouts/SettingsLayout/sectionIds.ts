/**
 * Typed section ids.
 *
 * The dialog is mounted once and driven through a global store, so its `sections` prop cannot type the hooks that
 * open it. Declare the sections with `defineSettingsSections` and hand the id union to the hook instead:
 *
 *   const sections = defineSettingsSections([{ id: 'billing', ... }, { id: 'team', ... }]);
 *   type AppSection = SettingsSectionId<typeof sections>;       // 'billing' | 'team' | built-in ids
 *   useSettingsDialog<AppSection>().open('biling');             // compile error
 *
 * Nothing here is runtime weight beyond two one-line functions.
 */

import type { SettingsSection } from './types';

/** Ids of the sections the layout ships (`builtins`). They are openable whether or not the host switched one off. */
export type BuiltinSettingsSectionId = 'account' | 'general' | 'api-keys';

/** The ids of a section list: the host's own plus the built-ins. Collapses to `string` if any id is not a literal. */
export type SettingsSectionId<S extends readonly { id: string }[]> = S[number]['id'] | BuiltinSettingsSectionId;

/**
 * Identity function that keeps each section's `id` as a literal type, so `SettingsSectionId<typeof sections>` is a
 * closed union.
 */
export function defineSettingsSections<const S extends SettingsSection[]>(sections: S): S {
  return sections;
}

/**
 * The address that opens the dialog on a section: `settingsHref('billing')` is `"#settings/billing"`. For a plain link
 * (`href`, `<a>`), a route table or an email; `useSettingsUrl` opens the dialog when the page lands on it.
 * `urlKey` follows `SettingsDialog`'s `urlKey` prop.
 */
export function settingsHref<Id extends string = string>(id: Id, urlKey = 'settings'): `#${string}/${Id}` {
  return `#${urlKey}/${id}`;
}
