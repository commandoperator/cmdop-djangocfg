/**
 * What hls.js may see of a master playlist. Pure text in, text out; no hls.js import.
 *
 * An audio group with a member that has no URI says "this sound is muxed into the video variants". When the same group also has members
 * with a URI (alternate sounds), hls.js (MSE) can play the alternates only if it can strip the muxed sound from the variants: it can for
 * MPEG-TS (it demuxes), not for fMP4 (passthrough keeps one `audiovideo` SourceBuffer, the alternate never gets a buffer and playback
 * never starts; switching to it later stalls the same way). Our packaged releases are fMP4, so such alternates are dropped and the
 * muxed sound plays. Native HLS (Safari) never goes through this and keeps every sound. The real fix is a master whose variants are
 * video-only with every sound as its own rendition (the copy-ladder layout); then nothing here changes the text.
 */

const ATTR = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;

function attrs(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const rest = line.slice(line.indexOf(':') + 1);
  for (const m of rest.matchAll(ATTR)) out[m[1]!] = m[2]!.replace(/^"|"$/g, '');
  return out;
}

/** The master without alternate audio renditions that share a group with a muxed (URI-less) one; unchanged when there are none. */
export function playableMaster(text: string): string {
  const lines = text.split(/\r?\n/);
  const audio = lines
    .filter((l) => l.startsWith('#EXT-X-MEDIA:'))
    .map(attrs)
    .filter((a) => a.TYPE === 'AUDIO');
  const muxed = new Set(audio.filter((a) => !a.URI).map((a) => a['GROUP-ID']));
  if (!audio.some((a) => a.URI && muxed.has(a['GROUP-ID']))) return text;
  return lines
    .filter((l) => {
      if (!l.startsWith('#EXT-X-MEDIA:')) return true;
      const a = attrs(l);
      return !(a.TYPE === 'AUDIO' && a.URI && muxed.has(a['GROUP-ID']));
    })
    .join('\n');
}
