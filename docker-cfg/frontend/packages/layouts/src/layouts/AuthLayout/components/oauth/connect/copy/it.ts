import type { OAuthOfferCopy } from './types';

export const it: OAuthOfferCopy = {
  title: "Collegare {provider}?",
  body: "La prossima volta basterà un clic. Hai eseguito l’accesso come {email}.",
  connect: "Collega {provider}",
  notNow: "Non ora",
  code: "Inserisci un codice dalla tua app di autenticazione.",
  wait: "Il codice non è stato accettato. Se lo hai appena usato per accedere, attendi il prossimo.",
  needsTwoFactor: "Per collegare {provider}, questo account deve prima attivare l’autenticazione a due fattori.",
  done: "{name} è collegato",
  undo: "Annulla",
  next: "Continua",
  taken: "Questo account {provider} appartiene già a un altro account su questo sito.",
  failed: "Impossibile collegare {provider}. Hai eseguito l’accesso e puoi riprovare nelle impostazioni.",
};
