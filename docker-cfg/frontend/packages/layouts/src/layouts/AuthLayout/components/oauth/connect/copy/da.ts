import type { OAuthOfferCopy } from './types';

export const da: OAuthOfferCopy = {
  title: "Forbind {provider}?",
  body: "Næste gang er ét klik nok. Du er logget ind som {email}.",
  connect: "Forbind {provider}",
  notNow: "Ikke nu",
  code: "Indtast en kode fra din godkendelsesapp.",
  wait: "Koden blev ikke accepteret. Hvis du lige har logget ind med den, så vent på den næste.",
  needsTwoFactor: "Denne konto skal først slå totrinsgodkendelse til for at forbinde {provider}.",
  done: "{name} er forbundet",
  undo: "Fortryd",
  next: "Fortsæt",
  taken: "Denne {provider}-konto hører allerede til en anden konto her.",
  failed: "{provider} kunne ikke forbindes. Du er logget ind og kan prøve igen i indstillingerne.",
};
