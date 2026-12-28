import type { OAuthOfferCopy } from './types';

export const ko: OAuthOfferCopy = {
  title: "{provider}을(를) 연결할까요?",
  body: "다음부터는 한 번만 누르면 로그인됩니다. 현재 {email}(으)로 로그인되어 있습니다.",
  connect: "{provider} 연결",
  notNow: "나중에",
  code: "인증 앱의 코드를 입력하세요.",
  wait: "코드가 승인되지 않았습니다. 방금 로그인에 사용했다면 다음 코드를 기다리세요.",
  needsTwoFactor: "{provider}을(를) 연결하려면 먼저 이 계정에서 2단계 인증을 켜야 합니다.",
  done: "{name} 연결됨",
  undo: "실행 취소",
  next: "계속",
  taken: "이 {provider} 계정은 이미 다른 계정에 연결되어 있습니다.",
  failed: "{provider}을(를) 연결하지 못했습니다. 로그인은 완료되었으며 설정에서 다시 시도할 수 있습니다.",
};
