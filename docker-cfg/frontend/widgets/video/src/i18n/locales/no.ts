import type { VideoCopy } from '../types'

export const no: VideoCopy = {
  player: {
    loading: "Laster inn…",
    busy: "Et øyeblikk…",
    error: "Kan ikke spille av denne videoen",
    retry: "Prøv igjen",
    auto: "Automatisk",
    recovering: "Kobler til på nytt…",
    tapFullscreen: "Trykk for fullskjerm",
    subtitleSdh: "for hørselshemmede",
    subtitleForced: "bare tvungne",
    subtitleAuto: "automatisk generert",
  },
  stories: {
    title: "Historier",
    close: "Lukk",
    mute: "Lyd av",
    unmute: "Lyd på",
    pause: "Pause",
    play: "Spill av",
    previous: "Forrige",
    next: "Neste",
    position: "{{current}} av {{total}}",
    failed: "Kan ikke spille av dette klippet",
  },
}
