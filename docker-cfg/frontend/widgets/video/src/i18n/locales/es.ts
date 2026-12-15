import type { VideoCopy } from '../types'

export const es: VideoCopy = {
  player: {
    loading: "Cargando…",
    busy: "Un momento…",
    error: "No se puede reproducir este vídeo",
    retry: "Reintentar",
    auto: "Automática",
    recovering: "Reconectando…",
    tapFullscreen: "Toca para pantalla completa",
    subtitleSdh: "para personas sordas",
    subtitleForced: "solo forzados",
    subtitleAuto: "generados automáticamente",
  },
  stories: {
    title: "Historias",
    close: "Cerrar",
    mute: "Silenciar",
    unmute: "Activar sonido",
    pause: "Pausa",
    play: "Reproducir",
    previous: "Anterior",
    next: "Siguiente",
    position: "{{current}} de {{total}}",
    failed: "No se puede reproducir este clip",
  },
}
