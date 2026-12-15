'use client';

import { createContext } from 'react';
import type { ReactNode } from 'react';

/** Menus a player adds to the skin's settings menu (first in the list), e.g. a picture choice the engine itself cannot list. */
export const ExtraSettings = createContext<ReactNode>(null);

/** A player's own Quality row (see `core/qualitySlot.ts`): when set, it takes the place of the engine's, so the menu never shows two. */
export const QualitySlot = createContext<ReactNode>(null);
