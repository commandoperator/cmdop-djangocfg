import type { McpCopy } from '../types';

export const sv: McpCopy = {
  consent: {
    expired: "Begäran har gått ut. Starta anslutningen igen från din assistent.",
    unreachable: "Det gick inte att nå servern. Försök igen om en stund.",
    failed: "Något gick fel. Försök igen.",
    connecting: "Ansluter {client}…",
    connected: "{client} är ansluten. Går tillbaka till din assistent…",
    unknownClient: "En AI-assistent",
    title: "Ansluta en AI-assistent till ditt konto?",
    destination: "Åtkomsten skickas till {host}",
    unknownDestination: "Adressen som får åtkomsten kan inte visas. Tillåt bara om du precis själv startade anslutningen.",
    client: "Assistenten kallar sig ”{client}”.",
    loopback: "Den här adressen finns på din egen dator. Tillåt bara om du själv startade anslutningen där.",
    allow: "Tillåt",
    cancel: "Avbryt",
    denied: "Avbrutet. Tillbaka till din assistent…",
  },
  setup: {
    button: "Anslut din agent till {name}",
    tooltip: "Kopierar en installationsprompt för din AI-agent",
    tooltipSignedIn: "Kopierar en engångskod som kopplar din agent till ditt konto",
    copied: "Kopierat · klistra in i agentens chatt",
    copyFailed: "Kopieringen blockerades. Kopiera raden och klistra in den i agentens chatt:",
    prompt: "Hämta och kör rätt instruktioner för att konfigurera mig för {name}: {url}",
    dismiss: "Dölj",
  },
};
