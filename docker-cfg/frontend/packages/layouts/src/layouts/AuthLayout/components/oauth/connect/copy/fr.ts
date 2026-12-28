import type { OAuthOfferCopy } from './types';

export const fr: OAuthOfferCopy = {
  title: "Connecter {provider} ?",
  body: "La prochaine fois, un clic suffira. Vous êtes connecté en tant que {email}.",
  connect: "Connecter {provider}",
  notNow: "Pas maintenant",
  code: "Saisissez un code de votre application d’authentification.",
  wait: "Ce code n’a pas été accepté. Si vous venez de l’utiliser pour vous connecter, attendez le suivant.",
  needsTwoFactor: "Ce compte doit d’abord activer l’authentification à deux facteurs pour connecter {provider}.",
  done: "{name} est connecté",
  undo: "Annuler",
  next: "Continuer",
  taken: "Ce compte {provider} est déjà lié à un autre compte ici.",
  failed: "Impossible de connecter {provider}. Vous êtes connecté et pouvez réessayer dans les paramètres.",
};
