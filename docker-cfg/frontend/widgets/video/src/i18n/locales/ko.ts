import type { VideoCopy } from '../types'

export const ko: VideoCopy = {
  player: {
    loading: "불러오는 중…",
    busy: "잠시만요…",
    error: "이 동영상을 재생할 수 없습니다",
    retry: "다시 시도",
    auto: "자동",
    recovering: "다시 연결하는 중…",
    tapFullscreen: "탭하여 전체 화면",
    subtitleSdh: "청각 장애인용",
    subtitleForced: "강제 자막만",
    subtitleAuto: "자동 생성",
  },
  stories: {
    title: "스토리",
    close: "닫기",
    mute: "음소거",
    unmute: "음소거 해제",
    pause: "일시정지",
    play: "재생",
    previous: "이전",
    next: "다음",
    position: "{{total}}개 중 {{current}}",
    failed: "이 클립을 재생할 수 없습니다",
  },
}
