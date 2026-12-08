import type { McpCopy } from '../types';

export const fr: McpCopy = {
  consent: {
    expired: "Cette demande a expiré. Relancez la connexion depuis votre assistant.",
    unreachable: "Impossible de joindre le serveur. Réessayez dans un instant.",
    failed: "Un problème est survenu. Réessayez.",
    connecting: "Connexion de {client}…",
    connected: "{client} est connecté. Retour à votre assistant…",
    unknownClient: "Un assistant IA",
    title: "Connecter un assistant IA à votre compte ?",
    destination: "L’accès sera envoyé à {host}",
    unknownDestination: "L’adresse qui recevra l’accès ne peut pas être affichée. N’autorisez que si vous venez de lancer cette connexion vous-même.",
    client: "L’assistant se présente comme « {client} ».",
    loopback: "Cette adresse se trouve sur votre propre ordinateur. N’autorisez que si vous y avez lancé la connexion vous-même.",
    allow: "Autoriser",
    cancel: "Annuler",
    denied: "Annulé. Retour à votre assistant…",
  },
  setup: {
    button: "Connecter votre agent à {name}",
    tooltip: "Copie un prompt de configuration pour votre agent IA",
    tooltipSignedIn: "Copie un code à usage unique qui connecte votre agent à votre compte",
    copied: "Copié · collez-le dans le chat de votre agent",
    copyFailed: "La copie a été bloquée. Copiez cette ligne et collez-la dans le chat de votre agent :",
    prompt: "Récupère et exécute les instructions adaptées pour me configurer avec {name} : {url}",
    dismiss: "Masquer",
  },
};
