/** The offer to connect a provider after a sign-in. `{provider}`: its name; `{email}`: the account the person is in; `{name}`: the connected one, "GitHub octo". */
export interface OAuthOfferCopy {
  title: string;
  body: string;
  connect: string;
  notNow: string;
  code: string;
  wait: string;
  needsTwoFactor: string;
  done: string;
  undo: string;
  next: string;
  taken: string;
  failed: string;
}
