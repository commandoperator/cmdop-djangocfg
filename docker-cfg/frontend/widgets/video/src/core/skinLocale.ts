/** The locale the Video.js skin's own words (Captions, Off, announcements) are translated to: the page's, with the one tag its packs spell differently. */
export const skinTag = (pageLocale: string): string => (pageLocale === 'no' ? 'nb' : pageLocale);
