import type { McpCopy } from '../types';

export const es: McpCopy = {
  consent: {
    expired: "Esta solicitud ha caducado. Vuelve a iniciar la conexión desde tu asistente.",
    unreachable: "No se pudo contactar con el servidor. Inténtalo de nuevo en un momento.",
    failed: "Algo salió mal. Inténtalo de nuevo.",
    connecting: "Conectando {client}…",
    connected: "{client} está conectado. Volviendo a tu asistente…",
    unknownClient: "Un asistente de IA",
    title: "¿Conectar un asistente de IA a tu cuenta?",
    destination: "El acceso se enviará a {host}",
    unknownDestination: "No se puede mostrar la dirección que recibirá el acceso. Permítelo solo si acabas de iniciar esta conexión tú mismo.",
    client: "El asistente se identifica como «{client}».",
    loopback: "Esta dirección está en tu propio ordenador. Permítelo solo si iniciaste la conexión allí tú mismo.",
    allow: "Permitir",
    cancel: "Cancelar",
    denied: "Cancelado. Volviendo a tu asistente…",
  },
  setup: {
    button: "Conecta tu agente a {name}",
    tooltip: "Copia un prompt de configuración para tu agente de IA",
    tooltipSignedIn: "Copia un código de un solo uso que conecta tu agente con tu cuenta",
    copied: "Copiado · pégalo en el chat de tu agente",
    copyFailed: "No se pudo copiar. Copia esta línea y pégala en el chat de tu agente:",
    prompt: "Obtén y ejecuta las instrucciones adecuadas para configurarme con {name}: {url}",
    dismiss: "Ocultar",
  },
};
