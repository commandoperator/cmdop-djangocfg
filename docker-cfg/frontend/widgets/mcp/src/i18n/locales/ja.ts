import type { McpCopy } from '../types';

export const ja: McpCopy = {
  consent: {
    expired: "このリクエストは期限切れです。アシスタントから接続をやり直してください。",
    unreachable: "サーバーに接続できません。しばらくしてから再試行してください。",
    failed: "問題が発生しました。もう一度お試しください。",
    connecting: "{client} を接続しています…",
    connected: "{client} を接続しました。アシスタントに戻ります…",
    unknownClient: "AIアシスタント",
    title: "AI アシスタントをアカウントに接続しますか？",
    destination: "アクセス権は {host} に送られます",
    unknownDestination: "アクセス権を受け取るアドレスを表示できません。この接続をご自身で開始した直後の場合にのみ許可してください。",
    client: "アシスタントは「{client}」と名乗っています。",
    loopback: "このアドレスはお使いのコンピューター上にあります。ご自身でそこから接続を開始した場合にのみ許可してください。",
    allow: "許可",
    cancel: "キャンセル",
    denied: "キャンセルしました。アシスタントに戻ります…",
  },
  setup: {
    button: "エージェントを {name} に接続",
    tooltip: "AI エージェント用のセットアップ用プロンプトをコピーします",
    tooltipSignedIn: "エージェントをあなたのアカウントに接続するワンタイムコードをコピーします",
    copied: "コピーしました · エージェントのチャットに貼り付けてください",
    copyFailed: "コピーできませんでした。この行をコピーしてエージェントのチャットに貼り付けてください：",
    prompt: "{url} から適切な手順を取得して実行し、{name} をセットアップしてください",
    dismiss: "非表示",
  },
};
