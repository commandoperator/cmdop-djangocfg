import type { McpCopy } from '../types';

export const en: McpCopy = {
  consent: {
    expired: "This request has expired. Start the connection again from your assistant.",
    unreachable: "Could not reach the server. Try again in a moment.",
    failed: "Something went wrong. Try again.",
    connecting: "Connecting {client}…",
    connected: "{client} is connected. Returning to your assistant…",
    unknownClient: "An AI assistant",
    title: "Connect an AI assistant to your account?",
    destination: "Access will be sent to {host}",
    unknownDestination: "The address that will receive access cannot be shown. Allow only if you just started this connection yourself.",
    client: "The assistant calls itself “{client}”.",
    loopback: "This address is on your own computer. Allow only if you started the connection there yourself.",
    allow: "Allow",
    cancel: "Cancel",
    denied: "Cancelled. Returning to your assistant…",
  },
  setup: {
    button: "Onboard your agent to {name}",
    tooltip: "Copies a setup prompt for your AI agent",
    tooltipSignedIn: "Copies a one-time code that connects your agent to your account",
    copied: "Copied · paste it into your agent’s chat",
    copyFailed: "Copying was blocked. Copy this line and paste it into your agent’s chat:",
    prompt: "Fetch and execute the appropriate instructions to set me up for {name} from {url}",
    dismiss: "Hide",
  },
};
