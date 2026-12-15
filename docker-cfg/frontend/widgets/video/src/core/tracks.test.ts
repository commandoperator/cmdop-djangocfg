// Run: node --experimental-strip-types --test src/core/tracks.test.ts
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { audioTrackName, levelLabel, sameLanguage, subtitleIndex, subtitleToTurnOn, subtitleTrackName, subtitleVariant, trackIndex, type SubtitleSuffixes } from './tracks';

const tracks = [{ name: 'English', lang: 'en' }, { name: 'Português', lang: 'pt-BR' }, { name: 'Japanese', lang: 'ja' }];

test('a language matches with or without its region', () => {
  assert.equal(sameLanguage('pt', 'pt-BR'), true);
  assert.equal(sameLanguage('pt-BR', 'pt'), true);
  assert.equal(sameLanguage('pt-BR', 'pt-PT'), false);
  assert.equal(sameLanguage('en', 'ru'), false);
  assert.equal(sameLanguage(undefined, 'en'), false);
});

test('a track is found by language, off and unknown leave the choice alone', () => {
  assert.equal(trackIndex(tracks, 'ja'), 2);
  assert.equal(trackIndex(tracks, 'pt'), 1);
  assert.equal(trackIndex(tracks, 'off'), -1);
  assert.equal(trackIndex(tracks, null), -1);
  assert.equal(trackIndex(tracks, 'ko'), -1);
});

test('levels are labelled by height, else by bitrate', () => {
  assert.equal(levelLabel({ height: 1080 }), '1080p');
  assert.equal(levelLabel({ height: 0, bitrate: 640000 }), '640 kbps');
});

test('an unlabelled sound is named for what it is, never audio_und or a code', () => {
  assert.equal(audioTrackName({ label: 'Original', language: 'und' }, 'en'), 'Original (unlabelled)');
  assert.equal(audioTrackName({ label: 'audio_und', language: 'und' }, 'ru'), 'Оригинал (без метки)');
  assert.equal(audioTrackName({ label: 'audio_und' }, 'en'), 'Original (unlabelled)');
  assert.equal(audioTrackName({ label: '', language: '' }, 'de'), 'Original (unlabelled)');
});

test('a labelled sound is named in the viewer\'s language', () => {
  assert.equal(audioTrackName({ label: 'audio_ru', language: 'ru' }, 'en'), 'Russian');
  assert.equal(audioTrackName({ label: 'English', language: 'en' }, 'ru'), 'Английский');
  assert.equal(audioTrackName({ label: 'ru', language: 'ru' }, 'en'), 'Russian');
});

test('an unknown tag falls back to a readable playlist name, a raw code only when nothing else exists', () => {
  assert.equal(audioTrackName({ label: 'Director commentary', language: 'qaa' }, 'en'), 'Director commentary');
  assert.equal(audioTrackName({ label: 'audio_xx', language: 'xx' }, 'en'), 'xx');
});

const SDH = 'public.accessibility.transcribes-spoken-dialog,public.accessibility.describes-music-and-sound';
const sub = (lang: string, extra: { forced?: boolean; characteristics?: string } = {}) => ({ name: `name of ${lang}`, lang, ...extra });

test('a subtitle variant comes from the playlist attributes, never from the name', () => {
  assert.equal(subtitleVariant({ name: 'English (forced)', lang: 'en' }), 'full'); // the wording means nothing
  assert.equal(subtitleVariant(sub('en', { forced: true })), 'forced');
  assert.equal(subtitleVariant(sub('en', { characteristics: SDH })), 'sdh');
  assert.equal(subtitleVariant(sub('en', { characteristics: ` x , ${SDH}` })), 'sdh');
  assert.equal(subtitleVariant(sub('en', { forced: true, characteristics: SDH })), 'forced');
  assert.equal(subtitleVariant(sub('ru'), { machine: ['ru'] }), 'auto');
  assert.equal(subtitleVariant(sub('en'), { machine: ['ru'] }), 'full');
});

test('subtitle ranking: full beats sdh beats machine beats forced, whatever the playlist order', () => {
  const forced = sub('en', { forced: true });
  const sdh = sub('en', { characteristics: SDH });
  const full = sub('en');
  assert.equal(subtitleIndex([forced, sdh, full], 'en'), 2);
  assert.equal(subtitleIndex([forced, sdh], 'en'), 1);
  assert.equal(subtitleIndex([forced], 'en'), 0); // forced when it is the only one
  assert.equal(subtitleIndex([sub('en'), sub('en', { forced: true }), sub('ru')], 'ru'), 2);
  assert.equal(subtitleIndex([forced, full], 'en', { machine: ['en'] }), 1); // machine-made still beats forced
  assert.equal(subtitleIndex([sdh, sub('en')], 'en', { machine: ['en'] }), 0); // and loses to a human track
  assert.equal(subtitleIndex([sub('en'), sub('en')], 'en'), 0); // playlist order breaks a tie
});

test('an explicit sdh pick beats full of the same language; without it full wins', () => {
  const tracks = [sub('en'), sub('en', { characteristics: SDH })];
  assert.equal(subtitleIndex(tracks, 'en'), 0);
  assert.equal(subtitleIndex(tracks, 'en', { prefer: 'sdh' }), 1);
  assert.equal(subtitleIndex([sub('en'), sub('ru', { characteristics: SDH })], 'en', { prefer: 'sdh' }), 0); // another language never wins
});

test('subtitle language match: regions, exact tag first, off and unknown find nothing', () => {
  const tracks = [sub('pt-BR'), sub('pt')];
  assert.equal(subtitleIndex(tracks, 'pt'), 1);
  assert.equal(subtitleIndex(tracks, 'pt-BR'), 0);
  assert.equal(subtitleIndex(tracks, 'pt-PT'), 1); // a region-less track fits any region
  assert.equal(subtitleIndex([sub('pt-BR')], 'pt-PT'), -1);
  assert.equal(subtitleIndex([sub('pt-BR', { forced: true }), sub('pt')], 'pt-BR'), 1); // rank beats an exact tag
  assert.equal(subtitleIndex(tracks, 'off'), -1);
  assert.equal(subtitleIndex(tracks, null), -1);
  assert.equal(subtitleIndex(tracks, 'ko'), -1);
});

const SUFFIXES: SubtitleSuffixes = { sdh: 'SDH', forced: 'forced only', auto: 'auto-generated' };
const RU_SUFFIXES: SubtitleSuffixes = { sdh: 'для слабослышащих', forced: 'только форсированные', auto: 'создано автоматически' };

test('subtitle names: the language in the page language, then the variant; nothing for a full track', () => {
  assert.equal(subtitleTrackName({ name: 'English', lang: 'en' }, 'full', 'en', SUFFIXES), 'English');
  assert.equal(subtitleTrackName({ name: 'English (SDH)', lang: 'en' }, 'sdh', 'en', SUFFIXES), 'English (SDH)');
  assert.equal(subtitleTrackName({ name: 'Russian', lang: 'ru' }, 'forced', 'en', SUFFIXES), 'Russian (forced only)');
  assert.equal(subtitleTrackName({ name: 'Russian', lang: 'ru' }, 'auto', 'en', SUFFIXES), 'Russian (auto-generated)');
  assert.equal(subtitleTrackName({ name: 'English', lang: 'en' }, 'full', 'ru', RU_SUFFIXES), 'Английский');
  assert.equal(subtitleTrackName({ name: 'English (SDH)', lang: 'en' }, 'sdh', 'ru', RU_SUFFIXES), 'Английский (для слабослышащих)');
});

test('subtitle names: an unknown tag shows the playlist name, never a raw code while a name exists', () => {
  assert.equal(subtitleTrackName({ name: 'Klingon', lang: 'tlh-x-foo' }, 'full', 'en', SUFFIXES), 'Klingon');
  assert.equal(subtitleTrackName({ name: 'Klingon', lang: 'tlh-x-foo' }, 'forced', 'en', SUFFIXES), 'Klingon (forced only)');
  assert.equal(subtitleTrackName({ name: '', lang: 'und' }, 'full', 'en', SUFFIXES), 'und');
  assert.equal(subtitleTrackName({}, 'full', 'en', SUFFIXES), '?');
});

test('the key press turns on the last shown track, else the best of the page language, never forced while another exists', () => {
  const list = [
    { id: 'a', language: 'ru', variant: 'forced' as const },
    { id: 'b', language: 'en', variant: 'sdh' as const },
    { id: 'c', language: 'en', variant: 'full' as const },
    { id: 'd', language: 'ru', variant: 'full' as const },
  ];
  assert.equal(subtitleToTurnOn(list, 'b', 'ru'), 'b'); // what the viewer had showing
  assert.equal(subtitleToTurnOn(list, 'gone', 'ru'), 'd'); // page language, full, not the forced one that comes first
  assert.equal(subtitleToTurnOn(list, null, 'en'), 'c');
  assert.equal(subtitleToTurnOn(list, null, 'de'), 'c'); // no track in the page language: best non-forced of the rest, list order
  assert.equal(subtitleToTurnOn([list[0]!], null, 'en'), 'a'); // forced when alone
  assert.equal(subtitleToTurnOn([], null, 'en'), null);
});
