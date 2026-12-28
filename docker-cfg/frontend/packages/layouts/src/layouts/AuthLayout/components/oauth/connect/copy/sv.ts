import type { OAuthOfferCopy } from './types';

export const sv: OAuthOfferCopy = {
  title: "Ansluta {provider}?",
  body: "Nästa gång räcker ett klick. Du är inloggad som {email}.",
  connect: "Anslut {provider}",
  notNow: "Inte nu",
  code: "Ange en kod från din autentiseringsapp.",
  wait: "Koden godtogs inte. Om du nyss loggade in med den, vänta på nästa.",
  needsTwoFactor: "Det här kontot måste först slå på tvåfaktorsautentisering för att ansluta {provider}.",
  done: "{name} är anslutet",
  undo: "Ångra",
  next: "Fortsätt",
  taken: "Det här {provider}-kontot hör redan till ett annat konto här.",
  failed: "{provider} kunde inte anslutas. Du är inloggad och kan försöka igen i inställningarna.",
};
