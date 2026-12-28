import type { OAuthOfferCopy } from './types';

export const nl: OAuthOfferCopy = {
  title: "{provider} koppelen?",
  body: "De volgende keer is één klik genoeg. Je bent ingelogd als {email}.",
  connect: "{provider} koppelen",
  notNow: "Niet nu",
  code: "Voer een code uit je authenticator-app in.",
  wait: "Die code is niet geaccepteerd. Heb je er net mee ingelogd, wacht dan op de volgende.",
  needsTwoFactor: "Dit account moet eerst tweestapsverificatie inschakelen om {provider} te koppelen.",
  done: "{name} is gekoppeld",
  undo: "Ongedaan maken",
  next: "Doorgaan",
  taken: "Dit {provider}-account hoort hier al bij een ander account.",
  failed: "{provider} kon niet worden gekoppeld. Je bent ingelogd en kunt het opnieuw proberen in Instellingen.",
};
