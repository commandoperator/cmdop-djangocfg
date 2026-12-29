/** The line above the composer when the connection dropped or an answer stalled; each value is the copy key it reads (`reconnecting`, `stalled`, `notLoaded`).
 * `closed`: found out when the chat was opened, before anybody asked; `unavailable`: a question was refused, and the transcript says so. */
export type SessionNotice = Extract<keyof AssistantCopy, 'reconnecting' | 'stalled' | 'notLoaded'> | 'closed' | 'unavailable';

/** Every string the assistant draws itself, in one language. The dictionaries are bundled (`locales/`), so a host passes a language and nothing else. `{{name}}` marks a value to fill. */
export interface AssistantCopy {
  /** Panel and sheet. */
  close: string;
  resize: string;
  /** A viewer who cannot write yet. */
  lockedTitle: string;
  lockedBody: string;
  lockedComposer: string;
  /** A guest's chat is closed for today (the visitors' budget is spent, or a cap): sign in to go on. */
  guestClosedTitle: string;
  guestClosedBody: string;
  signIn: string;
  /** The quiet line for a guest who has had a few answers, and its ×. */
  guestInvite: string;
  guestInviteLater: string;
  /** The floating button's teaser. */
  hint: string;
  /** What the assistant is doing while an answer streams. */
  statusThinking: string;
  statusSearching: string;
  statusAnswering: string;
  /** One plain sentence per refusal or failure. */
  errAuth: string;
  /** 403: the account is signed in and may not write in this chat (a plan, a role). Signing in again does not help. */
  errForbidden: string;
  /** A visitor used up anonymous chat: sign in to keep the conversation going. */
  errSignIn: string;
  errBusy: string;
  /** An `invalid` refusal the client cannot name (a context refusal, an empty text, a host's own check): neutral, it does not guess a cause. */
  errInvalid: string;
  /** An `invalid` refusal of the text for its length (`field: "text"`, `detail: "too_long"`). */
  errTooLong: string;
  /** A file the server refused: over the size limit, or a type it does not take. */
  errTooLarge: string;
  errUnsupportedFile: string;
  /** `{{seconds}}`: how long to wait. */
  errRate: string;
  errUnavailable: string;
  /** Before the link to the contact page, while the assistant cannot answer. */
  unavailableHint: string;
  /** An answer that could not be had: the stream failed, or a refusal without words of its own. */
  failed: string;
  /** The line above the composer when the connection drops or an answer stalls, and its action. */
  reconnecting: string;
  stalled: string;
  /** The conversation from before could not be read: the chat is empty and works, the action reads it again. */
  notLoaded: string;
  retry: string;
  /** The link to the site's contact page while the assistant cannot answer. */
  contactUs: string;
  /** Under an answer whose action failed, before the action's name, or alone. */
  notDone: string;
  /** The same for an action that broke off (a timeout): it may have been done. */
  notCertain: string;
  /** The page plaque above the composer: what it means (read before the page's name), its ×, and the muted state with its undo. */
  pageShared: string;
  stopSharingPage: string;
  pageNotShared: string;
  sharePage: string;
  /** The button on a card or a product page that opens the assistant on that thing, and the × that ends it. */
  askAbout: string;
  stopAskingAbout: string;
  /** Sessions: start a new chat, the list of earlier ones, and its empty line. */
  newChat: string;
  sessions: string;
  sessionsEmpty: string;
  /** The history screen: the search field, the line for a search with no hit, and the control that returns to the chat. */
  sessionsSearch: string;
  sessionsNoMatch: string;
  sessionsBack: string;
  loadError: string;
  /** The "Help" link under the composer and its list of keys. */
  helpLabel: string;
  helpDictate: string;
  helpToggle: string;
  /** Name and tooltip of the floating button. */
  fabLabel: string;
  helpSend: string;
  helpStop: string;
  helpRecall: string;
  helpNewline: string;
  /** The composer's model switch: the three starter aliases and what each is for (`useModelAliases`). */
  modelAuto: string;
  modelAutoHint: string;
  modelFast: string;
  modelFastHint: string;
  modelSmart: string;
  modelSmartHint: string;
  /** A dictation that the server writes down: waiting for the browser's permission, the open microphone, the wait for the text, and its two buttons. */
  dictationAllow: string;
  dictationListening: string;
  dictationWriting: string;
  dictationCancel: string;
  dictationDone: string;
  /** What went wrong with it: no microphone; silence; a failure that may pass (Retry stands beside it); a recording that is of no use; the share for now is used up. */
  errMicrophone: string;
  errNothingHeard: string;
  errDictation: string;
  errDictationAgain: string;
  errDictationRate: string;
}
