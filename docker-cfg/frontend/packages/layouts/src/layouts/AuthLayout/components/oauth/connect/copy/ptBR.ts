import type { OAuthOfferCopy } from './types';

export const ptBR: OAuthOfferCopy = {
  title: "Conectar {provider}?",
  body: "Da próxima vez, um clique basta. Você entrou como {email}.",
  connect: "Conectar {provider}",
  notNow: "Agora não",
  code: "Digite um código do seu aplicativo autenticador.",
  wait: "O código não foi aceito. Se você acabou de usá-lo para entrar, espere o próximo.",
  needsTwoFactor: "Esta conta precisa ativar a autenticação de dois fatores antes de conectar {provider}.",
  done: "{name} está conectado",
  undo: "Desfazer",
  next: "Continuar",
  taken: "Esta conta do {provider} já pertence a outra conta neste site.",
  failed: "Não foi possível conectar {provider}. Você entrou e pode tentar de novo nas configurações.",
};
