import type { McpCopy } from '../types';

export const it: McpCopy = {
  consent: {
    expired: "Questa richiesta è scaduta. Avvia di nuovo il collegamento dal tuo assistente.",
    unreachable: "Impossibile raggiungere il server. Riprova tra poco.",
    failed: "Qualcosa è andato storto. Riprova.",
    connecting: "Collegamento di {client}…",
    connected: "{client} è collegato. Ritorno al tuo assistente…",
    unknownClient: "Un assistente IA",
    title: "Collegare un assistente IA al tuo account?",
    destination: "L’accesso verrà inviato a {host}",
    unknownDestination: "Non è possibile mostrare l’indirizzo che riceverà l’accesso. Consenti solo se hai appena avviato tu questa connessione.",
    client: "L’assistente si presenta come «{client}».",
    loopback: "Questo indirizzo si trova sul tuo computer. Consenti solo se hai avviato tu la connessione lì.",
    allow: "Consenti",
    cancel: "Annulla",
    denied: "Annullato. Torno al tuo assistente…",
  },
  setup: {
    button: "Collega il tuo agente a {name}",
    tooltip: "Copia un prompt di configurazione per il tuo agente IA",
    tooltipSignedIn: "Copia un codice monouso che collega il tuo agente al tuo account",
    copied: "Copiato · incollalo nella chat del tuo agente",
    copyFailed: "La copia è stata bloccata. Copia questa riga e incollala nella chat del tuo agente:",
    prompt: "Recupera ed esegui le istruzioni adatte per configurarmi con {name}: {url}",
    dismiss: "Nascondi",
  },
};
