import type { OAuthOfferCopy } from './types';

export const ja: OAuthOfferCopy = {
  title: "{provider} を連携しますか？",
  body: "次回からワンクリックでログインできます。現在 {email} でログインしています。",
  connect: "{provider} を連携",
  notNow: "今はしない",
  code: "認証アプリのコードを入力してください。",
  wait: "コードが受け付けられませんでした。ログインに使ったばかりの場合は、次のコードをお待ちください。",
  needsTwoFactor: "{provider} を連携するには、まずこのアカウントで二要素認証を有効にしてください。",
  done: "{name} を連携しました",
  undo: "元に戻す",
  next: "続ける",
  taken: "この {provider} アカウントは、すでに別のアカウントに連携されています。",
  failed: "{provider} を連携できませんでした。ログインは完了しています。設定からもう一度お試しください。",
};
