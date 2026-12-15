/**
 * Puts the remembered volume on a media element at the start of a film and reports only the viewer's own changes.
 * `volumechange` fires for the viewer's slider and for every write we make ourselves (the start, a forced mute, a host command), and
 * the Video.js store persists nothing, so each of our writes records the state it expects; an event that shows exactly that state is ours.
 * No React and no storage here: the host keeps the record.
 */
import { isOwnVolumeState, volumeToApply, type MediaVolume, type VolumeApply } from './preferences';

/** The slice of the media element (or the Video.js adapter around it) this reads and drives. */
export interface VolumeMedia extends MediaVolume {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

const expected = new WeakMap<object, VolumeApply>();

/** Writes volume and mute without it counting as the viewer's action. */
export function setQuietly(media: MediaVolume, change: VolumeApply): void {
  if (change.volume === undefined && change.muted === undefined) return;
  expected.set(media, { ...expected.get(media), ...change });
  if (change.volume !== undefined) media.volume = change.volume;
  if (change.muted !== undefined) media.muted = change.muted;
}

/** A mute the system needs (the browser refused sound before a gesture): this film only, never remembered. */
export function muteQuietly(media: MediaVolume): void {
  expected.set(media, { muted: true });
  media.muted = true;
}

/** Listens for the viewer's volume and mute changes; returns the way to stop. */
export function watchViewerVolume(media: VolumeMedia, onViewer: (state: MediaVolume) => void): () => void {
  const handler = () => {
    const state = { volume: media.volume, muted: media.muted };
    if (isOwnVolumeState(expected.get(media), state)) return;
    expected.delete(media); // the viewer has the wheel from here on
    onViewer(state);
  };
  media.addEventListener('volumechange', handler);
  return () => media.removeEventListener('volumechange', handler);
}

let settable: boolean | undefined;

/** Whether script can set the volume here (iOS: no), asked once per page on a throwaway element. Without a DOM: true. */
export function canSetVolume(make: () => { volume: number } = () => document.createElement('video')): boolean {
  if (settable !== undefined) return settable;
  try {
    const el = make();
    const before = el.volume;
    el.volume = 0.5;
    settable = el.volume === 0.5;
    el.volume = before;
  } catch {
    settable = typeof document === 'undefined';
  }
  return settable;
}

/** Applies the remembered level and mute (read-only volume: mute only) and starts watching the viewer; returns the way to stop. */
export function startVolume(media: VolumeMedia, remembered: { volume?: number; muted?: boolean }, onViewer: (state: MediaVolume) => void): () => void {
  setQuietly(media, volumeToApply(remembered, canSetVolume()));
  return watchViewerVolume(media, onViewer);
}

/**
 * Plays; when the browser refuses sound without a gesture (`NotAllowedError`) on an unmuted start, starts muted for this film only
 * (the skin's mute button shows it) and stores nothing. Any other failure is left to the engine's own error handling. Resolves true
 * when playback started, false when it did not (the skin's Play is then the viewer's way to start). `onMuted`: the muted fallback played
 * (report only: a sound refusal is otherwise invisible in the diagnostics).
 */
export async function playOrMute(media: VolumeMedia & { play(): Promise<void> | void }, onReject?: (name: string) => void, onMuted?: () => void): Promise<boolean> {
  try {
    await media.play();
    return true;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name ?? 'Error';
    if (name !== 'NotAllowedError' || media.muted) {
      onReject?.(name);
      return false;
    }
    muteQuietly(media);
    try {
      await media.play();
      onMuted?.();
      return true;
    } catch (again) {
      // Refused even muted: the viewer's Play press starts it.
      onReject?.((again as { name?: string } | null)?.name ?? 'Error');
      return false;
    }
  }
}
