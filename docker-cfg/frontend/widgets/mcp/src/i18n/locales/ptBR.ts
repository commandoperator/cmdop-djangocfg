import type { McpCopy } from '../types';

export const ptBR: McpCopy = {
  consent: {
    expired: "Esta solicitação expirou. Inicie a conexão de novo pelo seu assistente.",
    unreachable: "Não foi possível acessar o servidor. Tente de novo em instantes.",
    failed: "Algo deu errado. Tente novamente.",
    connecting: "Conectando {client}…",
    connected: "{client} está conectado. Voltando ao seu assistente…",
    unknownClient: "Um assistente de IA",
    title: "Conectar um assistente de IA à sua conta?",
    destination: "O acesso será enviado para {host}",
    unknownDestination: "Não foi possível mostrar o endereço que receberá o acesso. Permita somente se você mesmo acabou de iniciar esta conexão.",
    client: "O assistente se apresenta como “{client}”.",
    loopback: "Este endereço está no seu próprio computador. Permita somente se você mesmo iniciou a conexão nele.",
    allow: "Permitir",
    cancel: "Cancelar",
    denied: "Cancelado. Voltando ao seu assistente…",
  },
  setup: {
    button: "Conecte seu agente a {name}",
    tooltip: "Copia um prompt de configuração para seu agente de IA",
    tooltipSignedIn: "Copia um código de uso único que conecta seu agente à sua conta",
    copied: "Copiado · cole no chat do seu agente",
    copyFailed: "A cópia foi bloqueada. Copie esta linha e cole no chat do seu agente:",
    prompt: "Busque e execute as instruções adequadas para me configurar com {name}: {url}",
    dismiss: "Ocultar",
  },
};
