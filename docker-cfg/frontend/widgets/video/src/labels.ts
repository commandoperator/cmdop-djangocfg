import { en } from './i18n/locales/en'

/** The player's own words. The skin's control names (Play, Mute, Captions, Quality) come from Video.js's packs in the page language. */
export interface PlayerLabels {
  loading: string
  busy: string
  error: string
  retry: string
  /** The quality choice that lets the source pick. */
  auto: string
  /** The centred line while the player brings the video back after a long pause or a break. */
  recovering: string
  /** The pill when a turn to landscape could not go fullscreen by itself. */
  tapFullscreen: string
  /** What follows a language in the subtitle menu: hard-of-hearing, foreign lines only, machine-made. */
  subtitleSdh: string
  subtitleForced: string
  subtitleAuto: string
}

/** English, from the bundled dictionary (`i18n/locales/en.ts` is the one source). */
export const DEFAULT_LABELS: PlayerLabels = en.player
