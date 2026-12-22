/** "Talk to a person" (`request_human`). The consent text is the site's own, from the server, not here. */
export interface HumanCardCopy {
  readonly title: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly note: string;
  readonly send: string;
  readonly sent: string;
  readonly failed: string;
  /** The server's `rate_limited`: this visitor or address already sent its requests today. */
  readonly limited: string;
  /** The server's `invalid`: the email or the phone did not pass. */
  readonly invalid: string;
}

/** A request the assistant wrote and the person sends (`request_confirm`); fields, Send and the errors are those of `HumanCardCopy`. */
export interface RequestCardCopy {
  readonly title: string;
  /** Before the recipient, followed by a colon. */
  readonly to: string;
  /** Before the masked email and phone, followed by a colon. */
  readonly replyTo: string;
  readonly ask: string;
  /** Before the site's own consent text. */
  readonly agree: string;
  readonly writeYourself: string;
  /** A newer card replaced this one. */
  readonly outdated: string;
}
