import type { McpCopy } from '../types';

export const de: McpCopy = {
  consent: {
    expired: "Diese Anfrage ist abgelaufen. Starten Sie die Verbindung in Ihrem Assistenten neu.",
    unreachable: "Server nicht erreichbar. Bitte versuchen Sie es gleich noch einmal.",
    failed: "Etwas ist schiefgelaufen. Versuchen Sie es erneut.",
    connecting: "{client} wird verbunden…",
    connected: "{client} ist verbunden. Zurück zu Ihrem Assistenten…",
    unknownClient: "Ein KI-Assistent",
    title: "Einen KI-Assistenten mit Ihrem Konto verbinden?",
    destination: "Der Zugriff geht an {host}",
    unknownDestination: "Die Adresse, die den Zugriff erhält, kann nicht angezeigt werden. Erlauben Sie nur, wenn Sie die Verbindung gerade selbst gestartet haben.",
    client: "Der Assistent nennt sich „{client}“.",
    loopback: "Diese Adresse liegt auf Ihrem eigenen Computer. Erlauben Sie nur, wenn Sie die Verbindung dort selbst gestartet haben.",
    allow: "Erlauben",
    cancel: "Abbrechen",
    denied: "Abgebrochen. Zurück zu Ihrem Assistenten…",
  },
  setup: {
    button: "Agent mit {name} verbinden",
    tooltip: "Kopiert einen Setup-Prompt für deinen KI-Agenten",
    tooltipSignedIn: "Kopiert einen Einmalcode, der Ihren Agenten mit Ihrem Konto verbindet",
    copied: "Kopiert · in den Chat deines Agenten einfügen",
    copyFailed: "Kopieren wurde blockiert. Kopiere diese Zeile und füge sie in den Chat deines Agenten ein:",
    prompt: "Rufe die passenden Anweisungen ab und führe sie aus, um mich mit {name} einzurichten: {url}",
    dismiss: "Ausblenden",
  },
};
