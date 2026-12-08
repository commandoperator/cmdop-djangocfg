import type { McpCopy } from '../types';

export const ko: McpCopy = {
  consent: {
    expired: "요청이 만료되었습니다. 어시스턴트에서 연결을 다시 시작하세요.",
    unreachable: "서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.",
    failed: "문제가 발생했습니다. 다시 시도해 주세요.",
    connecting: "{client} 연결 중…",
    connected: "{client}이(가) 연결되었습니다. 어시스턴트로 돌아가는 중…",
    unknownClient: "AI 어시스턴트",
    title: "AI 어시스턴트를 계정에 연결할까요?",
    destination: "접근 권한이 {host}(으)로 전송됩니다",
    unknownDestination: "접근 권한을 받을 주소를 표시할 수 없습니다. 방금 직접 이 연결을 시작한 경우에만 허용하세요.",
    client: "어시스턴트가 자신을 ‘{client}’(이)라고 소개합니다.",
    loopback: "이 주소는 내 컴퓨터에 있습니다. 직접 그곳에서 연결을 시작한 경우에만 허용하세요.",
    allow: "허용",
    cancel: "취소",
    denied: "취소했습니다. 어시스턴트로 돌아갑니다…",
  },
  setup: {
    button: "에이전트를 {name}에 연결",
    tooltip: "AI 에이전트용 설정 프롬프트를 복사합니다",
    tooltipSignedIn: "에이전트를 내 계정에 연결하는 일회용 코드를 복사합니다",
    copied: "복사됨 · 에이전트 채팅에 붙여 넣으세요",
    copyFailed: "복사가 차단되었습니다. 이 줄을 복사해 에이전트 채팅에 붙여 넣으세요:",
    prompt: "{url}에서 알맞은 안내를 가져와 실행해 {name} 설정을 완료하세요",
    dismiss: "숨기기",
  },
};
