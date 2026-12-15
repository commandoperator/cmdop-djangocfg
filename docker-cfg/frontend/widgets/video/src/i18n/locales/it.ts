import type { VideoCopy } from '../types'

export const it: VideoCopy = {
  player: {
    loading: "Caricamento…",
    busy: "Un attimo…",
    error: "Impossibile riprodurre questo video",
    retry: "Riprova",
    auto: "Automatica",
    recovering: "Riconnessione…",
    tapFullscreen: "Tocca per lo schermo intero",
    subtitleSdh: "per non udenti",
    subtitleForced: "solo forzati",
    subtitleAuto: "generati automaticamente",
  },
  stories: {
    title: "Storie",
    close: "Chiudi",
    mute: "Disattiva audio",
    unmute: "Attiva audio",
    pause: "Pausa",
    play: "Riproduci",
    previous: "Precedente",
    next: "Successiva",
    position: "{{current}} di {{total}}",
    failed: "Impossibile riprodurre questa clip",
  },
}
