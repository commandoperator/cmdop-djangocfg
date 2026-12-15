import type { VideoCopy } from '../types'

export const sv: VideoCopy = {
  player: {
    loading: "Läser in…",
    busy: "Ett ögonblick…",
    error: "Det går inte att spela upp videon",
    retry: "Försök igen",
    auto: "Automatisk",
    recovering: "Återansluter…",
    tapFullscreen: "Tryck för helskärm",
    subtitleSdh: "för hörselskadade",
    subtitleForced: "endast tvingade",
    subtitleAuto: "automatiskt genererade",
  },
  stories: {
    title: "Berättelser",
    close: "Stäng",
    mute: "Ljud av",
    unmute: "Ljud på",
    pause: "Pausa",
    play: "Spela upp",
    previous: "Föregående",
    next: "Nästa",
    position: "{{current}} av {{total}}",
    failed: "Det går inte att spela upp klippet",
  },
}
