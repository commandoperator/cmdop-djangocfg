import type { OAuthOfferCopy } from './types';

export const pl: OAuthOfferCopy = {
  title: "Połączyć {provider}?",
  body: "Następnym razem wystarczy jedno kliknięcie. Zalogowano jako {email}.",
  connect: "Połącz {provider}",
  notNow: "Nie teraz",
  code: "Wpisz kod z aplikacji uwierzytelniającej.",
  wait: "Kod nie został przyjęty. Jeśli właśnie użyto go do logowania, poczekaj na następny.",
  needsTwoFactor: "Aby połączyć {provider}, to konto musi najpierw włączyć uwierzytelnianie dwuskładnikowe.",
  done: "{name} połączono",
  undo: "Cofnij",
  next: "Dalej",
  taken: "To konto {provider} należy już do innego konta w tym serwisie.",
  failed: "Nie udało się połączyć {provider}. Jesteś zalogowany i możesz spróbować ponownie w ustawieniach.",
};
