import type { OAuthOfferCopy } from './types';

export const en: OAuthOfferCopy = {
  title: "Connect {provider}?",
  body: "Next time one press signs you in. You are signed in as {email}.",
  connect: "Connect {provider}",
  notNow: "Not now",
  code: "Enter a code from your authenticator app.",
  wait: "That code was not accepted. If you have just used it to sign in, wait for the next one.",
  needsTwoFactor: "This account has to turn on two-factor authentication before it can connect {provider}.",
  done: "{name} is connected",
  undo: "Undo",
  next: "Continue",
  taken: "This {provider} account already belongs to another account here.",
  failed: "{provider} could not be connected. You are signed in, and can try again in Settings.",
};
