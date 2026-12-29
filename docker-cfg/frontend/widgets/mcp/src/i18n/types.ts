/**
 * The package's copy schema. English is the schema of record: every locale is
 * typed against `McpCopy`, so a missing key fails `tsc`, not the render.
 */

/** The approval status line of the Settings dialog. `{client}` is filled in. */
export interface McpConsentCopy {
  expired: string;
  unreachable: string;
  /** The server answered but refused or failed (401, 403, 5xx): not a network problem. */
  failed: string;
  /** `{client}`: no longer shown (the request is answered with Allow / Cancel); kept so existing dictionaries stay valid. */
  connecting: string;
  /** `{client}`: shown for the moment before the browser returns to the assistant. */
  connected: string;
  /** When the client sent no name. */
  unknownClient: string;
  /** The consent card's heading. */
  title: string;
  /** `{host}`: where the code goes (the redirect's host), shown in bold. The primary fact: names are self-declared. */
  destination: string;
  /** When the request carried no readable destination. */
  unknownDestination: string;
  /** `{client}`: the name the client registered, shown as a claim. */
  client: string;
  /** Extra warning when the destination is localhost / 127.0.0.1 / [::1]. */
  loopback: string;
  allow: string;
  cancel: string;
  /** After Cancel, for the moment before the browser returns to the assistant. */
  denied: string;
}

/** The setup pill (`McpSetupButton`). */
export interface McpSetupCopy {
  /** The pill's words at every width, next to the clients' marks: three or so, no name. */
  button: string;
  /** `{name}`: the pill's accessible name. It begins with the words of `button`, so that what is seen can be spoken. */
  buttonLabel: string;
  /** On hover: what the press does. */
  tooltip: string;
  /** On hover for a signed-in person: the press grants access (a one-time code that connects their agent to their account). */
  tooltipSignedIn: string;
  /** Under the pill for a few seconds after a guest's copy. */
  copied: string;
  /** In the pill for a few seconds after a successful copy. */
  copiedShort: string;
  /** Under the pill while the copied code lives: whose account, once, 10 minutes, only one's own agent. */
  codeNote: string;
  /** In its place once the ten minutes are over: the line is dead, press again. */
  codeEnded: string;
  /** Signed in, and no code was to be had: the line is copied and works, with a sign-in. */
  copiedNoCode: string;
  /** Above the selectable line when the browser refused to copy. */
  copyFailed: string;
  /** `{name}` and `{url}` (the setup instructions) are filled in: the line pasted into an agent. No key. */
  prompt: string;
  /** Accessible name of the close button beside the pill. */
  dismiss: string;
}

/** The list of a person's connected programs (`McpConnections`). Dates come formatted for the locale. */
export interface McpConnectionsCopy {
  empty: string;
  /** `{date}` */
  connected: string;
  /** `{date}` */
  lastUsed: string;
  notUsed: string;
  /** `{date}`: the project gave the connection an end. */
  ends: string;
  disconnect: string;
  /** `{client}`: asked before it is ended. */
  confirm: string;
  keep: string;
  /** The list could not be read. */
  loadFailed: string;
  /** A disconnect did not go through: the program still has access. */
  endFailed: string;
  retry: string;
}

/** The block for a settings page (`McpAgents`). */
export interface McpAgentsCopy {
  /** `{name}`: what this is and whose. The host may give its own sentence. */
  about: string;
  /** Above the host's first questions. */
  questions: string;
  /** Above the list of connected programs. */
  connections: string;
  /** In place of the list: what happens after connecting. */
  empty: string;
}

export interface McpCopy {
  consent: McpConsentCopy;
  setup: McpSetupCopy;
  connections: McpConnectionsCopy;
  agents: McpAgentsCopy;
}
