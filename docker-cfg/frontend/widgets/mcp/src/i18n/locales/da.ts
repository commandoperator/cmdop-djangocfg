import type { McpCopy } from '../types';

export const da: McpCopy = {
  consent: {
    expired: "Anmodningen er udløbet. Start forbindelsen igen fra din assistent.",
    unreachable: "Serveren kunne ikke nås. Prøv igen om lidt.",
    failed: "Noget gik galt. Prøv igen.",
    connecting: "Forbinder {client}…",
    connected: "{client} er forbundet. Vender tilbage til din assistent…",
    unknownClient: "En AI-assistent",
    title: "Forbinde en AI-assistent med din konto?",
    destination: "Adgangen sendes til {host}",
    unknownDestination: "Adressen, der får adgangen, kan ikke vises. Tillad kun, hvis du selv lige har startet forbindelsen.",
    client: "Assistenten kalder sig »{client}«.",
    loopback: "Denne adresse er på din egen computer. Tillad kun, hvis du selv har startet forbindelsen der.",
    allow: "Tillad",
    cancel: "Annuller",
    denied: "Annulleret. Tilbage til din assistent…",
  },
  setup: {
    button: "Forbind din agent med {name}",
    tooltip: "Kopierer en opsætningsprompt til din AI-agent",
    tooltipSignedIn: "Kopierer en engangskode, der forbinder din agent med din konto",
    copied: "Kopieret · indsæt i agentens chat",
    copyFailed: "Kopiering blev blokeret. Kopiér linjen, og indsæt den i agentens chat:",
    prompt: "Hent og udfør de rette instruktioner for at sætte mig op med {name}: {url}",
    dismiss: "Skjul",
  },
};
