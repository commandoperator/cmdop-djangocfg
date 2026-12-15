import type { PlayerLabels } from '../labels'
import type { StoriesLabels } from '../stories/VideoStories'

/** Every word the package draws or announces; the Video.js skin's own control names come from its packs. */
export interface VideoCopy {
  player: PlayerLabels
  stories: StoriesLabels
}
