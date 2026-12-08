import type { McpCopy } from '../types';

export const pl: McpCopy = {
  consent: {
    expired: "To żądanie wygasło. Rozpocznij łączenie ponownie w swoim asystencie.",
    unreachable: "Nie można połączyć się z serwerem. Spróbuj za chwilę.",
    failed: "Coś poszło nie tak. Spróbuj ponownie.",
    connecting: "Łączenie z {client}…",
    connected: "{client} jest połączony. Powrót do asystenta…",
    unknownClient: "Asystent AI",
    title: "Połączyć asystenta AI z Twoim kontem?",
    destination: "Dostęp zostanie przekazany do {host}",
    unknownDestination: "Nie można pokazać adresu, który otrzyma dostęp. Zezwól tylko wtedy, gdy to Ty przed chwilą rozpocząłeś to połączenie.",
    client: "Asystent przedstawia się jako „{client}”.",
    loopback: "Ten adres znajduje się na Twoim komputerze. Zezwól tylko wtedy, gdy to Ty rozpocząłeś tam połączenie.",
    allow: "Zezwól",
    cancel: "Anuluj",
    denied: "Anulowano. Wracamy do asystenta…",
  },
  setup: {
    button: "Połącz agenta z {name}",
    tooltip: "Kopiuje prompt konfiguracji dla Twojego agenta AI",
    tooltipSignedIn: "Kopiuje jednorazowy kod, który łączy Twojego agenta z Twoim kontem",
    copied: "Skopiowano · wklej w czacie agenta",
    copyFailed: "Kopiowanie zablokowano. Skopiuj ten wiersz i wklej go w czacie agenta:",
    prompt: "Pobierz i wykonaj odpowiednie instrukcje, aby skonfigurować mnie z {name}: {url}",
    dismiss: "Ukryj",
  },
};
