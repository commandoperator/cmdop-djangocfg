/** Words of the shells themselves: loading lines, menus, the language picker, names for a screen reader. English is the schema of record. */
export interface ShellCopy {
  checking: string;
  toSignIn: string;
  loading: string;
  copy: string;
  /** `{{count}}` */
  attemptsLeft: string;
  more: string;
  actions: string;
  home: string;
  user: string;
  noSection: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  sidebarOpen: string;
  sidebarClose: string;
  sidebarResize: string;
  sidebarViews: string;
  navigation: string;
  languageTitle: string;
  languageSubtitle: string;
  languageSearch: string;
  languageNone: string;
  languageChange: string;
  clearSearch: string;
  close: string;
  themeLocked: string;
  noSettings: string;
  avatar: string;
  avatarPick: string;
  avatarTooLarge: string;
  avatarUpdated: string;
  avatarFailed: string;
  keyCopyFailed: string;
  staffTitle: string;
  staffText: string;
  /** `{{email}}` */
  signedInAs: string;
  signOut: string;
  /** What a visitor reads when a request or the page fails: a title, a sentence, the number for support. */
  errors: {
    badAnswer: string;
    serverDown: string;
    serverError: string;
    denied: string;
    notFound: string;
    connection: string;
    wrong: string;
    tryAgain: string;
    unreachable: string;
    workingOnIt: string;
    noPermission: string;
    missing: string;
    checkConnection: string;
    unexpected: string;
    /** `{{id}}` */
    reference: string;
  };
}
