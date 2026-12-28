import type { OAuthOfferCopy } from './types';

export const de: OAuthOfferCopy = {
  title: "{provider} verbinden?",
  body: "Beim nächsten Mal genügt ein Klick. Sie sind als {email} angemeldet.",
  connect: "{provider} verbinden",
  notNow: "Nicht jetzt",
  code: "Geben Sie einen Code aus Ihrer Authenticator-App ein.",
  wait: "Der Code wurde nicht angenommen. Falls Sie sich gerade damit angemeldet haben, warten Sie auf den nächsten.",
  needsTwoFactor: "Dieses Konto muss erst die Zwei-Faktor-Authentifizierung einschalten, um {provider} zu verbinden.",
  done: "{name} ist verbunden",
  undo: "Rückgängig",
  next: "Weiter",
  taken: "Dieses {provider}-Konto gehört hier bereits zu einem anderen Konto.",
  failed: "{provider} konnte nicht verbunden werden. Sie sind angemeldet und können es in den Einstellungen erneut versuchen.",
};
