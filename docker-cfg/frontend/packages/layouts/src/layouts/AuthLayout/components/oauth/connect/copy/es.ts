import type { OAuthOfferCopy } from './types';

export const es: OAuthOfferCopy = {
  title: "¿Conectar {provider}?",
  body: "La próxima vez bastará un clic. Has iniciado sesión como {email}.",
  connect: "Conectar {provider}",
  notNow: "Ahora no",
  code: "Introduce un código de tu aplicación de autenticación.",
  wait: "No se aceptó ese código. Si acabas de usarlo para iniciar sesión, espera al siguiente.",
  needsTwoFactor: "Esta cuenta debe activar primero la autenticación en dos pasos para conectar {provider}.",
  done: "{name} está conectado",
  undo: "Deshacer",
  next: "Continuar",
  taken: "Esta cuenta de {provider} ya pertenece a otra cuenta de este sitio.",
  failed: "No se pudo conectar {provider}. Has iniciado sesión y puedes volver a intentarlo en Ajustes.",
};
