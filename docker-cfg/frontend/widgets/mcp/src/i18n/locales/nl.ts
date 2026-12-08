import type { McpCopy } from '../types';

export const nl: McpCopy = {
  consent: {
    expired: "Dit verzoek is verlopen. Start de verbinding opnieuw vanuit je assistent.",
    unreachable: "De server is niet bereikbaar. Probeer het zo opnieuw.",
    failed: "Er ging iets mis. Probeer het opnieuw.",
    connecting: "{client} wordt verbonden…",
    connected: "{client} is verbonden. Terug naar je assistent…",
    unknownClient: "Een AI-assistent",
    title: "Een AI-assistent aan je account koppelen?",
    destination: "De toegang gaat naar {host}",
    unknownDestination: "Het adres dat de toegang krijgt, kan niet worden getoond. Sta alleen toe als je deze verbinding net zelf hebt gestart.",
    client: "De assistent noemt zichzelf ‘{client}’.",
    loopback: "Dit adres staat op je eigen computer. Sta alleen toe als je de verbinding daar zelf hebt gestart.",
    allow: "Toestaan",
    cancel: "Annuleren",
    denied: "Geannuleerd. Terug naar je assistent…",
  },
  setup: {
    button: "Verbind je agent met {name}",
    tooltip: "Kopieert een setup-prompt voor je AI-agent",
    tooltipSignedIn: "Kopieert een eenmalige code die je agent aan je account koppelt",
    copied: "Gekopieerd · plak het in de chat van je agent",
    copyFailed: "Kopiëren werd geblokkeerd. Kopieer deze regel en plak hem in de chat van je agent:",
    prompt: "Haal de juiste instructies op en voer ze uit om mij in te stellen voor {name}: {url}",
    dismiss: "Verbergen",
  },
};
