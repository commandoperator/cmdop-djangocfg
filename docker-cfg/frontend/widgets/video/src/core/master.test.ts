// Run: node --experimental-strip-types --test src/core/master.test.ts
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { playableMaster } from './master';

// The F1 twin (hvk-233538442_456239019) as the package job wrote it: Russian muxed into the fMP4 variants, English as an alternate.
const MUXED_PLUS_ALTERNATE = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-INDEPENDENT-SEGMENTS',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="original",LANGUAGE="ru",AUTOSELECT=YES,DEFAULT=YES',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",AUTOSELECT=YES,DEFAULT=NO,CHANNELS="2",URI="audio_en/index.m3u8"',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,URI="subs_en/index.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=1108107,RESOLUTION=640x266,CODECS="avc1.640015,mp4a.40.2",AUDIO="aud",SUBTITLES="subs"',
  '360p/index.m3u8',
  '',
].join('\n');

test('an alternate sound next to a muxed one is dropped; the muxed sound, subtitles and variants stay', () => {
  const out = playableMaster(MUXED_PLUS_ALTERNATE);
  assert.ok(!out.includes('audio_en/index.m3u8'));
  assert.ok(out.includes('NAME="original",LANGUAGE="ru"'));
  assert.ok(out.includes('subs_en/index.m3u8'));
  assert.ok(out.includes('360p/index.m3u8'));
  assert.equal(out.split('\n').length, MUXED_PLUS_ALTERNATE.split('\n').length - 1);
});

test('every sound as its own rendition (the copy-ladder layout) is left as is', () => {
  const ladder = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",AUTOSELECT=YES,DEFAULT=YES,CHANNELS="2",URI="audio_en/index.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Russian",LANGUAGE="ru",AUTOSELECT=YES,DEFAULT=NO,CHANNELS="2",URI="audio_ru/index.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1000000,CODECS="avc1.640015,mp4a.40.2",AUDIO="aud"',
    '360p/index.m3u8',
  ].join('\n');
  assert.equal(playableMaster(ladder), ladder);
});

test('a muxed sound in another group does not touch this group', () => {
  const two = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="original",LANGUAGE="ru",DEFAULT=YES',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="b",NAME="English",LANGUAGE="en",URI="audio_en/index.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="b"',
    'v.m3u8',
  ].join('\n');
  assert.equal(playableMaster(two), two);
});

test('a media playlist and a master without sounds are left as is', () => {
  const media = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg_00001.m4s\n#EXT-X-ENDLIST\n';
  assert.equal(playableMaster(media), media);
  const plain = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n360p/index.m3u8\n';
  assert.equal(playableMaster(plain), plain);
});

test('CRLF masters are handled', () => {
  const out = playableMaster(MUXED_PLUS_ALTERNATE.replace(/\n/g, '\r\n'));
  assert.ok(!out.includes('audio_en/index.m3u8'));
  assert.ok(out.includes('360p/index.m3u8'));
});
