import type { McpCopy } from '../types';

export const no: McpCopy = {
  consent: {
    expired: "Forespørselen har utløpt. Start tilkoblingen på nytt fra assistenten din.",
    unreachable: "Får ikke kontakt med serveren. Prøv igjen om litt.",
    failed: "Noe gikk galt. Prøv igjen.",
    connecting: "Kobler til {client}…",
    connected: "{client} er tilkoblet. Går tilbake til assistenten din…",
    unknownClient: "En AI-assistent",
    title: "Koble en KI-assistent til kontoen din?",
    destination: "Tilgangen sendes til {host}",
    unknownDestination: "Adressen som får tilgangen, kan ikke vises. Tillat bare hvis du selv nettopp startet tilkoblingen.",
    client: "Assistenten kaller seg «{client}».",
    loopback: "Denne adressen er på din egen datamaskin. Tillat bare hvis du selv startet tilkoblingen der.",
    allow: "Tillat",
    cancel: "Avbryt",
    denied: "Avbrutt. Tilbake til assistenten…",
  },
  setup: {
    button: "Koble agenten din til {name}",
    tooltip: "Kopierer en oppsettsprompt for AI-agenten din",
    tooltipSignedIn: "Kopierer en engangskode som kobler agenten din til kontoen din",
    copied: "Kopiert · lim inn i agentens chat",
    copyFailed: "Kopiering ble blokkert. Kopier linjen og lim den inn i agentens chat:",
    prompt: "Hent og kjør riktige instruksjoner for å sette meg opp med {name}: {url}",
    dismiss: "Skjul",
  },
};
