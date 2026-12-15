/**
 * @djangocfg/widget-video — a universal video player for every site.
 * Styles: `@import "@djangocfg/widget-video/styles";` after the design system's stylesheet.
 */
export { VideoPlayer, type VideoPlayerProps, type VideoSourceKind, type FreshSource } from './VideoPlayer'
export { DEFAULT_LABELS, type PlayerLabels } from './labels'
export type { Rendition } from './core/renditions'
export type { MediaVolume, VolumePreference } from './core/preferences'
export type { DiagReport } from './ui/recover/useRecovery'
export { StageCenter, StageScope, useStageMessage } from './stage/StageProvider'
export type { StageMessage, StageTone } from './stage/stage'
export { isHlsUrl, ratioOf } from './source'
export { VideoStories, DEFAULT_STORIES_LABELS, type VideoStoriesProps, type StoryClip, type StoriesLabels } from './stories/VideoStories'
export type { HotkeyScope } from './ui/hotkeyScope'
export { VIDEO_DICTIONARIES, useVideoCopy, type VideoCopy } from './i18n'
