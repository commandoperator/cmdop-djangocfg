/** Strings of the install offer. English is the schema of record; `{{name}}` is the app's name. */
export interface PwaInstallCopy {
  title: string;
  body: string;
  install: string;
  /** The bar's button when installing takes steps. */
  howTo: string;
  notNow: string;
  never: string;
  close: string;
  /** What it is called when the page names none; goes into `{{name}}`. */
  thisApp: string;
  iosTitle: string;
  iosShare: string;
  /** Under the first step: newer iPhones hide Share behind the "..." button. */
  iosShareHint: string;
  iosAdd: string;
  iosConfirm: string;
  inAppTitle: string;
  inAppSafari: string;
  inAppChrome: string;
}
