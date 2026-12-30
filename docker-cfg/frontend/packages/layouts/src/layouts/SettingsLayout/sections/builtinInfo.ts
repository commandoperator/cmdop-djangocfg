'use client';

import { Bug, KeyRound, Settings as SettingsIcon, UserRound } from 'lucide-react';

import type { BuiltinSettingsSectionId } from '../sectionIds';
import type { SettingsBuiltins, SettingsGroup, SettingsSection } from '../types';
import type { SettingsCopy } from '../i18n';

/**
 * The (unlabelled) group Account and Preferences belong to — they open the rail, like Claude. App sections can reuse this id
 * to sit alongside the built-ins, or define their own groups.
 */
export const BUILTIN_GROUP: SettingsGroup = { id: 'general', order: 0 };

/** Developer-facing sections (API keys). */
export const PLATFORM_GROUP: SettingsGroup = { id: 'platform', order: 1 };

/** A built-in section without its panel. */
export type BuiltinSectionInfo = Omit<SettingsSection, 'content'> & { id: BuiltinSettingsSectionId | 'debug' };

export interface DescribeBuiltinArgs {
  builtins: SettingsBuiltins;
  copy: SettingsCopy;
}

/**
 * Which built-in sections there are, and what they are called; nav labels come from the Settings dictionaries. Everything is on by default.
 *
 * `SettingsDialog` stands on every signed-in page and needs this much for its menus. Import no panel here: they bring the phone numbers of
 * the whole world and a QR code, and come with `SettingsForm` when the dialog opens.
 */
export function describeBuiltinSections({
  builtins,
  copy,
}: DescribeBuiltinArgs): BuiltinSectionInfo[] {
  const { general = true, account = true, apiKeys = true, debug = false } = builtins;
  const sections: BuiltinSectionInfo[] = [];

  if (account) {
    sections.push({
      id: 'account',
      label: copy.nav.account,
      icon: UserRound,
      group: BUILTIN_GROUP.id,
      title: copy.nav.account,
      keywords: ['profile', 'name', 'email', 'avatar', 'security', '2fa', 'two-factor', 'mfa', 'authenticator', 'devices', 'sessions', 'sign out'],
    });
  }

  if (general) {
    sections.push({
      id: 'general',
      label: copy.nav.preferences,
      icon: SettingsIcon,
      group: BUILTIN_GROUP.id,
      title: copy.nav.preferences,
      keywords: ['theme', 'appearance', 'dark', 'light', 'language', 'locale', 'preferences'],
    });
  }

  if (apiKeys) {
    sections.push({
      id: 'api-keys',
      label: copy.nav.apiKeys,
      icon: KeyRound,
      group: PLATFORM_GROUP.id,
      title: copy.nav.apiKeys,
      description: copy.nav.apiKeysDescription,
      keywords: ['api', 'token', 'key', 'secret', 'developer'],
    });
  }

  if (debug) {
    sections.push({
      id: 'debug',
      label: copy.nav.debug,
      icon: Bug,
      group: PLATFORM_GROUP.id,
      title: copy.nav.debug,
      description: copy.debug.description,
      keywords: ['viewport', 'scroll', 'hud', 'diagnostics'],
    });
  }

  return sections;
}
