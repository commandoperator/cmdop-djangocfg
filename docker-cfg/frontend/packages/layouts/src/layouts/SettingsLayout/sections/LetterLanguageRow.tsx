'use client';

import React from 'react';

import { useAuth } from '@djangocfg/api/auth';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SettingRow } from '@djangocfg/ui-core/components';

import { useProfileSave } from '../hooks/useProfileSave';
import { useSettingsCopy } from '../i18n';
import { languageName, LETTER_LANGUAGES, letterLanguageOf } from '../letterLanguages';

const OPTIONS = LETTER_LANGUAGES.map((code) => ({ code, name: languageName(code) })).sort((a, b) => a.name.localeCompare(b.name));

/**
 * The language that e-mails come in, kept in the account. Apart from the language of the page: a letter goes out when no page is open, and the
 * first sign-in may have been in somebody else's browser.
 */
export const LetterLanguageRow: React.FC = () => {
  const copy = useSettingsCopy();
  const { user } = useAuth();
  const { save } = useProfileSave();
  if (!user) return null;

  return (
    <SettingRow
      label={copy.prefs.letterLanguage}
      action={
        <Select value={letterLanguageOf(user.language) ?? ''} onValueChange={(code) => void save('language', code)}>
          <SelectTrigger className="w-72 max-w-full" aria-label={copy.prefs.letterLanguage}>
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {OPTIONS.map(({ code, name }) => (
              <SelectItem key={code} value={code} lang={code}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
};
