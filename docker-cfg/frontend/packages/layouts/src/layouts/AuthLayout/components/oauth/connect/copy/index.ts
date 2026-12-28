'use client';

import { createCopy, type Locale } from '@djangocfg/i18n/copy';

import { ar } from './ar';
import { da } from './da';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { ja } from './ja';
import { ko } from './ko';
import { nl } from './nl';
import { no } from './no';
import { pl } from './pl';
import { ptBR } from './ptBR';
import { ru } from './ru';
import { sv } from './sv';
import { tr } from './tr';
import { zh } from './zh';
import type { OAuthOfferCopy } from './types';

export type { OAuthOfferCopy } from './types';

export const OAUTH_OFFER_DICTIONARIES: Readonly<Record<Locale, OAuthOfferCopy>> = {
  en, ru, de, fr, es, it, nl, pl, sv, no, da, tr, ar, ja, ko, zh,
  'pt-BR': ptBR,
};

export const useOAuthOfferCopy = createCopy(OAUTH_OFFER_DICTIONARIES).useCopy;
