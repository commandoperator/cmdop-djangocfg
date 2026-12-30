'use client';

import React from 'react';

import type { SettingsSection } from '../types';
import { AccountSection } from './AccountSection';
import { ApiKeysSection } from './ApiKeysSection';
import { describeBuiltinSections, type BuiltinSectionInfo, type DescribeBuiltinArgs } from './builtinInfo';
import { DebugSection } from './DebugSection';
import { GeneralSection } from './GeneralSection';

export { BUILTIN_GROUP, PLATFORM_GROUP } from './builtinInfo';

interface BuildBuiltinArgs extends DescribeBuiltinArgs {
  enableDeleteAccount: boolean;
  generalRows?: React.ReactNode;
}

/**
 * The enabled built-in sections with their panels. Pure function of the flags and the active `copy`.
 *
 * Security (2FA) is a block inside Account, not its own section — `/cfg/totp/*` ships with every django-cfg backend. Apps that truly
 * lack it opt out explicitly via `builtins.security: false`.
 */
export function buildBuiltinSections({ builtins, enableDeleteAccount, generalRows, copy }: BuildBuiltinArgs): SettingsSection[] {
  const { security = true, otherDevices = security, deleteAccount, apiKeys = true } = builtins;
  const panels: Record<BuiltinSectionInfo['id'], React.ReactNode> = {
    account: <AccountSection enableDeleteAccount={enableDeleteAccount} enableSecurity={security} otherDevices={otherDevices} deleteAccount={deleteAccount} apiKeys={apiKeys} />,
    general: <GeneralSection>{generalRows}</GeneralSection>,
    'api-keys': <ApiKeysSection />,
    debug: <DebugSection />,
  };
  return describeBuiltinSections({ builtins, copy }).map((section) => ({ ...section, content: panels[section.id] }));
}
