import type { OAuthOfferCopy } from './types';

export const no: OAuthOfferCopy = {
  title: "Koble til {provider}?",
  body: "Neste gang holder det med ett klikk. Du er logget inn som {email}.",
  connect: "Koble til {provider}",
  notNow: "Ikke nå",
  code: "Skriv inn en kode fra autentiseringsappen din.",
  wait: "Koden ble ikke godtatt. Hvis du nettopp logget inn med den, vent på den neste.",
  needsTwoFactor: "Denne kontoen må først slå på tofaktorautentisering for å koble til {provider}.",
  done: "{name} er koblet til",
  undo: "Angre",
  next: "Fortsett",
  taken: "Denne {provider}-kontoen tilhører allerede en annen konto her.",
  failed: "Kunne ikke koble til {provider}. Du er logget inn og kan prøve igjen i innstillingene.",
};
