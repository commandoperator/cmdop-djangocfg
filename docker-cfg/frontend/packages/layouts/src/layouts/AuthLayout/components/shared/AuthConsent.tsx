'use client';

import React, { memo } from 'react';

import { useAppT } from '@djangocfg/i18n';

export interface AuthConsentProps {
  termsUrl?: string;
  privacyUrl?: string;
  className?: string;
}

/**
 * AuthConsent — passive consent line shown under the submit button.
 *
 * Replaces the old opt-in checkbox: continuing *is* the consent, so this only
 * informs and links out. Shared by both the Centered and Split forms.
 *
 * In the page's language: a person agrees to a sentence they can read. The
 * whole sentence is one template, because the order of its words and the form
 * of the two names differ by language. Links always open in a new tab.
 *
 * Renders nothing when neither legal URL is provided (no empty line).
 */
function AuthConsentRaw({ termsUrl, privacyUrl, className = '' }: AuthConsentProps) {
  const t = useAppT();
  if (!termsUrl && !privacyUrl) return null;

  const terms = { href: termsUrl, label: t('layouts.auth.identifier.consent.terms') };
  const privacy = { href: privacyUrl, label: t('layouts.auth.identifier.consent.privacy') };
  const links: Record<string, typeof terms> = { '{terms}': terms, '{privacy}': privacy, '{document}': termsUrl ? terms : privacy };
  const sentence = t(termsUrl && privacyUrl ? 'layouts.auth.identifier.consent.both' : 'layouts.auth.identifier.consent.one');

  return (
    <p className={`auth-consent ${className}`}>
      {sentence.split(/(\{\w+\})/).map((part) => {
        const link = links[part];
        return link ? (
          <a key={part} href={link.href} target="_blank" rel="noopener noreferrer" className="auth-consent-link">
            {link.label}
          </a>
        ) : (
          part
        );
      })}
    </p>
  );
}

export const AuthConsent = memo(AuthConsentRaw);
